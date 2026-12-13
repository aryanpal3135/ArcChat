from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.core.database import Base
from app.core.deps import get_db
from app.core.security import utc_now
from app.main import app
from app.models import Message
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
def client(seeded_session, monkeypatch, tmp_path):
    def override_get_db():
        yield seeded_session

    monkeypatch.setattr("app.main.Base.metadata.create_all", lambda **_kw: None)
    monkeypatch.setattr("app.main.ensure_sqlite_columns", lambda _e: None)
    monkeypatch.setattr("app.main.seed_database", lambda _db: False)
    monkeypatch.setattr(uploads, "UPLOAD_DIR", tmp_path)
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


def test_emoji_reactions_over_websocket_and_persistence(client):
    demo_token, demo_id = _login_phone(client, "+911234567890")
    priya_token, priya_id = _login_phone(client, "+919876543210")

    convs = client.get("/conversations", headers={"Authorization": f"Bearer {demo_token}"}).json()
    dm_priya = next(c for c in convs if c["type"] == "direct" and c["other_user"]["id"] == priya_id)
    conv_id = dm_priya["id"]
    target_msg_id = dm_priya["last_message"]["id"]

    with (
        client.websocket_connect(f"/ws?token={demo_token}") as ws_demo,
        client.websocket_connect(f"/ws?token={priya_token}") as ws_priya,
    ):
        # Demo reacts with heart
        ws_demo.send_json(
            {"type": "message.reaction", "data": {"message_id": target_msg_id, "emoji": "❤️"}}
        )
        r1 = _recv_until(ws_priya, "message.reaction")
        assert r1["data"]["reactions"] == [{"user_id": demo_id, "emoji": "❤️"}]

        # Demo switches emoji to thumbs up (replaces, doesn't duplicate)
        ws_demo.send_json(
            {"type": "message.reaction", "data": {"message_id": target_msg_id, "emoji": "👍"}}
        )
        r2 = _recv_until(ws_priya, "message.reaction")
        assert r2["data"]["reactions"] == [{"user_id": demo_id, "emoji": "👍"}]

        # Priya also reacts with fire
        ws_priya.send_json(
            {"type": "message.reaction", "data": {"message_id": target_msg_id, "emoji": "🔥"}}
        )
        r3 = _recv_until(
            ws_demo,
            "message.reaction",
            predicate=lambda f: len(f["data"]["reactions"]) == 2,
        )
        assert len(r3["data"]["reactions"]) == 2

        # Demo clicks thumbs up again -> toggles off
        ws_demo.send_json(
            {"type": "message.reaction", "data": {"message_id": target_msg_id, "emoji": "👍"}}
        )
        r4 = _recv_until(
            ws_priya,
            "message.reaction",
            predicate=lambda f: len(f["data"]["reactions"]) == 1,
        )
        assert r4["data"]["reactions"] == [{"user_id": priya_id, "emoji": "🔥"}]

    # Persisted on REST history
    msgs = client.get(
        f"/conversations/{conv_id}/messages",
        headers={"Authorization": f"Bearer {demo_token}"},
    ).json()["items"]
    matched = next(m for m in msgs if m["id"] == target_msg_id)
    assert matched["reactions"] == [{"user_id": priya_id, "emoji": "🔥"}]


def test_attachment_upload_and_send(client, tmp_path):
    demo_token, _ = _login_phone(client, "+911234567890")
    priya_token, priya_id = _login_phone(client, "+919876543210")

    convs = client.get("/conversations", headers={"Authorization": f"Bearer {demo_token}"}).json()
    dm_priya = next(c for c in convs if c["type"] == "direct" and c["other_user"]["id"] == priya_id)
    conv_id = dm_priya["id"]

    upload_res = client.post(
        "/uploads",
        headers={"Authorization": f"Bearer {demo_token}"},
        files={"file": ("hello.png", b"\x89PNG\r\n\x1a\nfake-image", "image/png")},
    )
    assert upload_res.status_code == 200
    att = upload_res.json()
    assert att["attachment_name"] == "hello.png"
    assert att["attachment_type"] == "image/png"
    assert att["attachment_url"].startswith("/uploads/")
    # Confirm saved on disk in UPLOAD_DIR
    saved_files = list(tmp_path.iterdir())
    assert len(saved_files) == 1

    with (
        client.websocket_connect(f"/ws?token={demo_token}") as ws_demo,
        client.websocket_connect(f"/ws?token={priya_token}") as ws_priya,
    ):
        ws_demo.send_json(
            {
                "type": "message.send",
                "data": {
                    "conversation_id": conv_id,
                    "client_id": "att-msg-1",
                    "body": "",
                    "attachment_url": att["attachment_url"],
                    "attachment_name": att["attachment_name"],
                    "attachment_type": att["attachment_type"],
                },
            }
        )
        ack = _recv_until(ws_demo, "message.ack")
        assert ack["data"]["client_id"] == "att-msg-1"

        new_msg = _recv_until(ws_priya, "message.new")
        assert new_msg["data"]["message"]["attachment_url"] == att["attachment_url"]
        assert new_msg["data"]["message"]["attachment_name"] == "hello.png"


def test_disappearing_messages_timer_and_expiry(client, seeded_session):
    demo_token, _ = _login_phone(client, "+911234567890")
    priya_token, priya_id = _login_phone(client, "+919876543210")

    demo_headers = {"Authorization": f"Bearer {demo_token}"}
    priya_headers = {"Authorization": f"Bearer {priya_token}"}

    convs = client.get("/conversations", headers=demo_headers).json()
    dm_priya = next(c for c in convs if c["type"] == "direct" and c["other_user"]["id"] == priya_id)
    conv_id = dm_priya["id"]

    # Group admin check for disappearing timer
    study_grp = next(c for c in convs if c["type"] == "group" and c["name"] == "CS Study Group")
    assert (
        client.patch(
            f"/conversations/{study_grp['id']}/disappearing",
            headers=priya_headers,
            json={"seconds": 30},
        ).status_code
        == 403
    )

    # Enable 30s disappearing messages in 1:1 chat
    timer_res = client.patch(
        f"/conversations/{conv_id}/disappearing",
        headers=demo_headers,
        json={"seconds": 30},
    )
    assert timer_res.status_code == 200
    assert timer_res.json()["disappearing_seconds"] == 30

    with client.websocket_connect(f"/ws?token={demo_token}") as ws_demo:
        ws_demo.send_json(
            {
                "type": "message.send",
                "data": {
                    "conversation_id": conv_id,
                    "client_id": "ephemeral-1",
                    "body": "Secret vanishes soon",
                },
            }
        )
        ack = _recv_until(ws_demo, "message.ack")
        assert ack["data"]["expires_at"] is not None
        msg_id = ack["data"]["message_id"]

    # Visible before expiry, and serialized with explicit UTC timezone offset
    items_before = client.get(
        f"/conversations/{conv_id}/messages", headers=demo_headers
    ).json()["items"]
    matched_before = next(m for m in items_before if m["id"] == msg_id)
    assert matched_before["expires_at"].endswith("Z") or matched_before["expires_at"].endswith("+00:00")
    assert matched_before["created_at"].endswith("Z") or matched_before["created_at"].endswith("+00:00")

    # Simulate expiry in DB -> hidden from history, sync, and conversation last_message
    db_msg = seeded_session.get(Message, msg_id)
    db_msg.expires_at = utc_now() - timedelta(seconds=5)
    seeded_session.commit()

    after_ids = [
        m["id"]
        for m in client.get(f"/conversations/{conv_id}/messages", headers=demo_headers).json()["items"]
    ]
    assert msg_id not in after_ids

    sync_ids = [
        m["id"]
        for m in client.get("/sync?after_message_id=0", headers=demo_headers).json()["messages"]
    ]
    assert msg_id not in sync_ids

    refreshed_conv = client.get(f"/conversations/{conv_id}", headers=demo_headers).json()
    assert refreshed_conv["last_message"] is None or refreshed_conv["last_message"]["id"] != msg_id
