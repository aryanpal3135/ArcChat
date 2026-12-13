import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.core.database import Base
from app.core.deps import get_db
from app.main import app
from app.realtime.manager import manager
from app.routers import uploads
from app.seed import seed_database


@pytest.fixture()
def seeded_session():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_connection, _record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    session = TestingSessionLocal()
    try:
        seed_database(session)
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(seeded_session, monkeypatch):
    def override_get_db():
        yield seeded_session

    monkeypatch.setattr("app.main.Base.metadata.create_all", lambda **_kw: None)
    monkeypatch.setattr("app.main.ensure_sqlite_columns", lambda _e: None)
    monkeypatch.setattr("app.main.seed_database", lambda _db: False)
    manager.active_connections.clear()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    manager.active_connections.clear()
    app.dependency_overrides.clear()


def _login_phone(client: TestClient, phone: str) -> tuple[str, int]:
    res = client.post("/auth/verify-otp", json={"phone_number": phone, "otp": "123456"})
    assert res.status_code == 200
    data = res.json()
    return data["access_token"], data["user"]["id"]


def _recv_until(ws, expected_type: str, max_events: int = 15, predicate=None) -> dict:
    for _ in range(max_events):
        frame = ws.receive_json()
        if frame["type"] == expected_type and (predicate is None or predicate(frame)):
            return frame
    raise AssertionError(f"Did not receive {expected_type}")


def test_edit_pin_and_delete_messages(client):
    demo_token, _ = _login_phone(client, "+911234567890")
    priya_token, priya_id = _login_phone(client, "+919876543210")

    demo_headers = {"Authorization": f"Bearer {demo_token}"}
    priya_headers = {"Authorization": f"Bearer {priya_token}"}

    convs = client.get("/conversations", headers=demo_headers).json()
    dm_priya = next(c for c in convs if c["type"] == "direct" and c["other_user"]["id"] == priya_id)
    conv_id = dm_priya["id"]

    with (
        client.websocket_connect(f"/ws?token={demo_token}") as ws_demo,
        client.websocket_connect(f"/ws?token={priya_token}") as ws_priya,
    ):
        # Demo sends a message
        ws_demo.send_json(
            {
                "type": "message.send",
                "data": {"conversation_id": conv_id, "client_id": "act-1", "body": "Original text"},
            }
        )
        ack = _recv_until(ws_demo, "message.ack")
        msg_id = ack["data"]["message_id"]
        _recv_until(ws_priya, "message.new")

        # Priya cannot edit Demo's message
        ws_priya.send_json(
            {"type": "message.edit", "data": {"message_id": msg_id, "body": "Tampered"}}
        )
        err = _recv_until(ws_priya, "error")
        assert err["data"]["code"] == "message_edit_failed"

        # Demo edits their own message -> both receive message.updated
        ws_demo.send_json(
            {"type": "message.edit", "data": {"message_id": msg_id, "body": "Edited text"}}
        )
        upd_priya = _recv_until(ws_priya, "message.updated")
        assert upd_priya["data"]["message"]["body"] == "Edited text"
        assert upd_priya["data"]["message"]["edited_at"] is not None

        # Pin the edited message
        pin_res = client.patch(
            f"/conversations/{conv_id}/pin",
            headers=priya_headers,
            json={"message_id": msg_id},
        )
        assert pin_res.status_code == 200
        assert pin_res.json()["pinned_message_id"] == msg_id
        assert pin_res.json()["pinned_message"]["body"] == "Edited text"

        ev_pin = _recv_until(
            ws_demo,
            "conversation.updated",
            predicate=lambda f: f["data"].get("conversation", {}).get("pinned_message_id") == msg_id,
        )
        assert ev_pin["data"]["conversation"]["pinned_message"]["id"] == msg_id

        # Priya deletes for herself -> hidden for Priya, still visible for Demo
        ws_priya.send_json(
            {"type": "message.delete", "data": {"message_id": msg_id, "for_everyone": False}}
        )
        del_me = _recv_until(ws_priya, "message.deleted")
        assert del_me["data"] == {
            "message_id": msg_id,
            "conversation_id": conv_id,
            "for_everyone": False,
        }

        priya_msgs = client.get(f"/conversations/{conv_id}/messages", headers=priya_headers).json()["items"]
        assert all(m["id"] != msg_id for m in priya_msgs)

        demo_msgs = client.get(f"/conversations/{conv_id}/messages", headers=demo_headers).json()["items"]
        assert any(m["id"] == msg_id for m in demo_msgs)

        # Priya cannot delete Demo's message for everyone
        ws_priya.send_json(
            {"type": "message.delete", "data": {"message_id": msg_id, "for_everyone": True}}
        )
        del_err = _recv_until(ws_priya, "error")
        assert del_err["data"]["code"] == "message_delete_failed"

        # Demo deletes for everyone -> clears body & unpins automatically
        ws_demo.send_json(
            {"type": "message.delete", "data": {"message_id": msg_id, "for_everyone": True}}
        )
        del_all = _recv_until(ws_demo, "message.deleted")
        assert del_all["data"]["for_everyone"] is True

    demo_after = client.get(f"/conversations/{conv_id}/messages", headers=demo_headers).json()["items"]
    deleted_msg = next(m for m in demo_after if m["id"] == msg_id)
    assert deleted_msg["is_deleted"] is True
    assert deleted_msg["body"] == "This message was deleted"

    conv_after = client.get(f"/conversations/{conv_id}", headers=demo_headers).json()
    assert conv_after["pinned_message_id"] is None
    assert conv_after["pinned_message"] is None


def test_upload_xss_blocked_and_delete_for_me_last_message_fallback(client, tmp_path, monkeypatch):
    monkeypatch.setattr(uploads, "UPLOAD_DIR", tmp_path)
    demo_token, _ = _login_phone(client, "+911234567890")
    priya_token, priya_id = _login_phone(client, "+919876543210")
    demo_headers = {"Authorization": f"Bearer {demo_token}"}
    priya_headers = {"Authorization": f"Bearer {priya_token}"}

    # Block HTML / SVG uploads to prevent Stored XSS
    for bad_name, mime in [("evil.html", "text/html"), ("xss.svg", "image/svg+xml")]:
        bad_res = client.post(
            "/uploads",
            headers=demo_headers,
            files={"file": (bad_name, b"<script>alert(1)</script>", mime)},
        )
        assert bad_res.status_code == 400

    # Non-image file gets nosniff + Content-Disposition: attachment
    pdf_res = client.post(
        "/uploads",
        headers=demo_headers,
        files={"file": ("notes.pdf", b"%PDF-1.4 sample", "application/pdf")},
    )
    assert pdf_res.status_code == 200
    dl = client.get(pdf_res.json()["attachment_url"])
    assert dl.status_code == 200
    assert dl.headers.get("x-content-type-options") == "nosniff"
    assert "attachment" in dl.headers.get("content-disposition", "")

    # Delete-for-me on latest message falls back to previous visible message in GET /conversations
    convs = client.get("/conversations", headers=priya_headers).json()
    dm_priya = next(c for c in convs if c["type"] == "direct" and c["other_user"]["username"] == "aryan")
    conv_id = dm_priya["id"]
    msgs = client.get(f"/conversations/{conv_id}/messages", headers=priya_headers).json()["items"]
    latest_id = msgs[-1]["id"]
    prev_id = msgs[-2]["id"]

    with client.websocket_connect(f"/ws?token={priya_token}") as ws_priya:
        ws_priya.send_json(
            {"type": "message.delete", "data": {"message_id": latest_id, "for_everyone": False}}
        )
        _recv_until(ws_priya, "message.deleted")

    refreshed = client.get(f"/conversations/{conv_id}", headers=priya_headers).json()
    assert refreshed["last_message"]["id"] == prev_id
