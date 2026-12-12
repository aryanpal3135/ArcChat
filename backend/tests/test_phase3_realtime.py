import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from starlette.websockets import WebSocketDisconnect

import app.models  # noqa: F401
from app.core.database import Base
from app.core.deps import get_db
from app.main import app
from app.realtime.manager import manager
from app.seed import seed_database


@pytest.fixture()
def seeded_session():
    """Isolated seeded in-memory SQLite database per test."""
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


def _recv_until(ws, expected_type: str, max_events: int = 10) -> dict:
    """Read WebSocket events until expected_type arrives (skips presence/status noise)."""
    for _ in range(max_events):
        event_msg = ws.receive_json()
        if event_msg["type"] == expected_type:
            return event_msg
    raise AssertionError(f"Did not receive event '{expected_type}' within {max_events} frames")


def test_ws_rejects_missing_or_invalid_token(client):
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws"):
            pass

    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect("/ws?token=not-a-valid-jwt"):
            pass


def test_ws_ping_send_idempotency_receipts_and_typing(client):
    demo_token, demo_id = _login_phone(client, "+911234567890")
    priya_token, priya_id = _login_phone(client, "+919876543210")

    convs = client.get("/conversations", headers={"Authorization": f"Bearer {demo_token}"}).json()
    dm_priya = next(c for c in convs if c["type"] == "direct" and c["other_user"]["id"] == priya_id)
    conv_id = dm_priya["id"]

    with client.websocket_connect(f"/ws?token={demo_token}") as ws_demo:
        with client.websocket_connect(f"/ws?token={priya_token}") as ws_priya:
            # Demo should get presence.update when Priya connects
            pres = _recv_until(ws_demo, "presence.update")
            assert pres["data"]["user_id"] == priya_id
            assert pres["data"]["is_online"] is True

            # Ping -> Pong
            ws_demo.send_json({"type": "ping", "data": {}})
            pong = _recv_until(ws_demo, "pong")
            assert pong == {"type": "pong", "data": {}}

            # Typing start / stop (relayed, nothing stored in DB)
            ws_demo.send_json({"type": "typing.start", "data": {"conversation_id": conv_id}})
            t_on = _recv_until(ws_priya, "typing")
            assert t_on["data"] == {"conversation_id": conv_id, "user_id": demo_id, "is_typing": True}

            ws_demo.send_json({"type": "typing.stop", "data": {"conversation_id": conv_id}})
            t_off = _recv_until(ws_priya, "typing")
            assert t_off["data"] == {"conversation_id": conv_id, "user_id": demo_id, "is_typing": False}

            # Send message from Demo -> Priya
            ws_demo.send_json(
                {
                    "type": "message.send",
                    "data": {
                        "conversation_id": conv_id,
                        "client_id": "client-msg-1",
                        "body": "Realtime hello!",
                    },
                }
            )
            ack1 = _recv_until(ws_demo, "message.ack")
            assert ack1["data"]["client_id"] == "client-msg-1"
            assert ack1["data"]["status"] == "sent"
            msg_id = ack1["data"]["message_id"]

            new_msg = _recv_until(ws_priya, "message.new")
            assert new_msg["data"]["message"]["id"] == msg_id
            assert new_msg["data"]["message"]["body"] == "Realtime hello!"

            # Idempotent retry with same client_id -> same message_id, no duplicate
            ws_demo.send_json(
                {
                    "type": "message.send",
                    "data": {
                        "conversation_id": conv_id,
                        "client_id": "client-msg-1",
                        "body": "Realtime hello!",
                    },
                }
            )
            ack2 = _recv_until(ws_demo, "message.ack")
            assert ack2["data"]["message_id"] == msg_id

            # Priya sends message.delivered -> Demo gets message.status 'delivered'
            ws_priya.send_json({"type": "message.delivered", "data": {"message_ids": [msg_id]}})
            st_deliv = _recv_until(ws_demo, "message.status")
            assert st_deliv["data"] == {
                "message_id": msg_id,
                "conversation_id": conv_id,
                "status": "delivered",
                "user_id": priya_id,
            }

            # Priya sends message.read -> Demo gets message.status 'read'
            ws_priya.send_json(
                {
                    "type": "message.read",
                    "data": {"conversation_id": conv_id, "up_to_message_id": msg_id},
                }
            )
            st_read = _recv_until(ws_demo, "message.status")
            assert st_read["data"] == {
                "message_id": msg_id,
                "conversation_id": conv_id,
                "status": "read",
                "user_id": priya_id,
            }


def test_on_connect_delivers_pending_and_multitab_presence(client):
    demo_token, _demo_id = _login_phone(client, "+911234567890")
    maya_token, maya_id = _login_phone(client, "+919822233344")

    # Seeded chat Demo <-> Maya has an undelivered ('sent') message from Demo
    convs = client.get("/conversations", headers={"Authorization": f"Bearer {demo_token}"}).json()
    dm_maya = next(c for c in convs if c["type"] == "direct" and c["other_user"]["id"] == maya_id)
    pending_msg_id = dm_maya["last_message"]["id"]
    assert dm_maya["last_message"]["status"] == "sent"

    with client.websocket_connect(f"/ws?token={demo_token}") as ws_demo_tab1:
        # Open Maya's socket -> Demo gets presence.update online AND message.status 'delivered'
        with client.websocket_connect(f"/ws?token={maya_token}") as ws_maya_tab1:
            pres_on = _recv_until(ws_demo_tab1, "presence.update")
            assert pres_on["data"]["user_id"] == maya_id
            assert pres_on["data"]["is_online"] is True

            st_deliv = _recv_until(ws_demo_tab1, "message.status")
            assert st_deliv["data"]["message_id"] == pending_msg_id
            assert st_deliv["data"]["status"] == "delivered"

            # Open a second tab for Maya -> closing tab 1 must NOT mark Maya offline
            with client.websocket_connect(f"/ws?token={maya_token}") as _ws_maya_tab2:
                ws_maya_tab1.close()

                # Demo sends a message; Maya tab 2 should still receive it while tab 1 is closed
                ws_demo_tab1.send_json(
                    {
                        "type": "message.send",
                        "data": {
                            "conversation_id": dm_maya["id"],
                            "client_id": "maya-tab2-test",
                            "body": "Are you on tab 2?",
                        },
                    }
                )
                ack = _recv_until(ws_demo_tab1, "message.ack")
                msg_tab2 = _recv_until(_ws_maya_tab2, "message.new")
                assert msg_tab2["data"]["message"]["id"] == ack["data"]["message_id"]

        # Once Maya's last socket closes, Demo receives presence.update offline with last_seen_at
        pres_off = _recv_until(ws_demo_tab1, "presence.update")
        assert pres_off["data"]["user_id"] == maya_id
        assert pres_off["data"]["is_online"] is False
        assert pres_off["data"]["last_seen_at"] is not None


def test_group_receipt_requires_all_recipients_and_sync_rest_read(client):
    demo_token, _ = _login_phone(client, "+911234567890")
    priya_token, _ = _login_phone(client, "+919876543210")
    rohan_token, _ = _login_phone(client, "+919811122233")
    maya_token, maya_id = _login_phone(client, "+919822233344")

    convs = client.get("/conversations", headers={"Authorization": f"Bearer {demo_token}"}).json()
    study_grp = next(c for c in convs if c["type"] == "group" and c["name"] == "CS Study Group")
    grp_id = study_grp["id"]
    baseline_id = study_grp["last_message"]["id"]

    with (
        client.websocket_connect(f"/ws?token={demo_token}") as ws_demo,
        client.websocket_connect(f"/ws?token={priya_token}") as ws_priya,
        client.websocket_connect(f"/ws?token={rohan_token}") as ws_rohan,
        client.websocket_connect(f"/ws?token={maya_token}") as ws_maya,
    ):
        ws_demo.send_json(
            {
                "type": "message.send",
                "data": {
                    "conversation_id": grp_id,
                    "client_id": "grp-all-1",
                    "body": "Everyone check this!",
                },
            }
        )
        ack = _recv_until(ws_demo, "message.ack")
        msg_id = ack["data"]["message_id"]

        # Only after ALL 3 recipients deliver should Demo get 'delivered'
        ws_priya.send_json({"type": "message.delivered", "data": {"message_ids": [msg_id]}})
        ws_rohan.send_json({"type": "message.delivered", "data": {"message_ids": [msg_id]}})
        ws_maya.send_json({"type": "message.delivered", "data": {"message_ids": [msg_id]}})

        st_deliv = _recv_until(ws_demo, "message.status")
        assert st_deliv["data"]["message_id"] == msg_id
        assert st_deliv["data"]["status"] == "delivered"

        # Two read via WS, third reads via REST POST /conversations/{id}/read -> becomes 'read'
        ws_priya.send_json({"type": "message.read", "data": {"conversation_id": grp_id, "up_to_message_id": msg_id}})
        ws_rohan.send_json({"type": "message.read", "data": {"conversation_id": grp_id, "up_to_message_id": msg_id}})

        rest_read = client.post(
            f"/conversations/{grp_id}/read",
            headers={"Authorization": f"Bearer {maya_token}"},
            json={"up_to_message_id": msg_id},
        )
        assert rest_read.status_code == 200
        assert rest_read.json()["last_read_message_id"] == msg_id

        st_read = _recv_until(ws_demo, "message.status")
        assert st_read["data"]["message_id"] == msg_id
        assert st_read["data"]["status"] == "read"
        assert st_read["data"]["user_id"] == maya_id

    # Verify GET /sync returns the newly sent message when syncing after baseline_id
    sync_res = client.get(
        f"/sync?after_message_id={baseline_id}",
        headers={"Authorization": f"Bearer {priya_token}"},
    )
    assert sync_res.status_code == 200
    synced_ids = [m["id"] for m in sync_res.json()["messages"]]
    assert msg_id in synced_ids
