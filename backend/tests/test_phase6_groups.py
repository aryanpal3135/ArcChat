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


def _recv_until(ws, expected_type: str, max_events: int = 20, predicate=None) -> dict:
    for _ in range(max_events):
        frame = ws.receive_json()
        if frame["type"] == expected_type and (predicate is None or predicate(frame)):
            return frame
    raise AssertionError(f"Did not receive {expected_type}")


def test_group_create_rename_members_admin_and_ws_broadcast(client):
    demo_token, demo_id = _login_phone(client, "+911234567890")
    priya_token, priya_id = _login_phone(client, "+919876543210")
    dev_token, dev_id = _login_phone(client, "+919855566677")

    demo_headers = {"Authorization": f"Bearer {demo_token}"}
    priya_headers = {"Authorization": f"Bearer {priya_token}"}

    with client.websocket_connect(f"/ws?token={priya_token}") as ws_priya:
        # 1. Demo creates a new group with Priya
        created = client.post(
            "/conversations/group",
            headers=demo_headers,
            json={"name": "Project Team", "member_ids": [priya_id]},
        )
        assert created.status_code == 201
        grp = created.json()
        grp_id = grp["id"]
        assert grp["name"] == "Project Team"
        assert grp["last_message"]["type"] == "system"
        assert "created the group" in grp["last_message"]["body"]

        # Priya receives conversation.updated over WebSocket
        ev_created = _recv_until(ws_priya, "conversation.updated")
        assert ev_created["data"]["conversation"]["id"] == grp_id

        # 2. Non-admin Priya cannot rename or add members
        assert (
            client.patch(
                f"/conversations/{grp_id}",
                headers=priya_headers,
                json={"name": "Hacked"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                f"/conversations/{grp_id}/members",
                headers=priya_headers,
                json={"user_ids": [dev_id]},
            ).status_code
            == 403
        )

        # 3. Admin Demo renames the group -> system message + conversation.updated
        renamed = client.patch(
            f"/conversations/{grp_id}",
            headers=demo_headers,
            json={"name": "Signal Launch"},
        )
        assert renamed.status_code == 200
        assert renamed.json()["name"] == "Signal Launch"
        assert "Signal Launch" in renamed.json()["last_message"]["body"]

        ev_renamed = _recv_until(ws_priya, "conversation.updated")
        assert ev_renamed["data"]["conversation"]["name"] == "Signal Launch"

        # 4. Admin Demo adds Dev -> system message "Aryan Sharma added Dev Kapoor"
        added = client.post(
            f"/conversations/{grp_id}/members",
            headers=demo_headers,
            json={"user_ids": [dev_id]},
        )
        assert added.status_code == 200
        assert len(added.json()["members"]) == 3
        assert "added Dev Kapoor" in added.json()["last_message"]["body"]

        # 5. Admin Demo promotes Priya to admin, then removes Dev
        promoted = client.patch(
            f"/conversations/{grp_id}/members/{priya_id}",
            headers=demo_headers,
            json={"role": "admin"},
        )
        assert promoted.status_code == 200
        priya_role = next(m["role"] for m in promoted.json()["members"] if m["user_id"] == priya_id)
        assert priya_role == "admin"

        # Cannot demote last admin? Priya & Demo are both admins so demoting Demo works,
        # leaving Priya as sole admin; demoting Priya next should fail 400
        assert (
            client.patch(
                f"/conversations/{grp_id}/members/{demo_id}",
                headers=priya_headers,
                json={"role": "member"},
            ).status_code
            == 200
        )
        assert (
            client.patch(
                f"/conversations/{grp_id}/members/{priya_id}",
                headers=priya_headers,
                json={"role": "member"},
            ).status_code
            == 400
        )

        # Priya (now admin) removes Dev
        removed = client.delete(
            f"/conversations/{grp_id}/members/{dev_id}",
            headers=priya_headers,
        )
        assert removed.status_code == 200
        assert (
            client.get(
                f"/conversations/{grp_id}",
                headers={"Authorization": f"Bearer {dev_token}"},
            ).status_code
            == 403
        )

        # Re-adding Dev works cleanly even though Dev previously had a left_at row
        readded = client.post(
            f"/conversations/{grp_id}/members",
            headers=priya_headers,
            json={"user_ids": [dev_id]},
        )
        assert readded.status_code == 200
        assert len(readded.json()["members"]) == 3

        # Priya leaves group (self-leave) -> auto-promotes one remaining member if Priya was last admin
        left = client.delete(
            f"/conversations/{grp_id}/members/{priya_id}",
            headers=priya_headers,
        )
        assert left.status_code == 200

        ev_removed = _recv_until(
            ws_priya,
            "conversation.updated",
            predicate=lambda f: f["data"].get("removed") is True,
        )
        assert ev_removed["data"] == {"conversation_id": grp_id, "removed": True}

        # Verify remaining members include an admin
        detail = client.get(f"/conversations/{grp_id}", headers=demo_headers).json()
        assert any(m["role"] == "admin" for m in detail["members"])
