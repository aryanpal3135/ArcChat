import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.core.database import Base
from app.core.deps import get_db
from app.main import app
from app.seed import seed_database


@pytest.fixture()
def seeded_session():
    """Create an isolated in-memory SQLite DB and run seed_database once."""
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
        assert seed_database(session) is True
        # Second call must be a no-op because DB is no longer empty
        assert seed_database(session) is False
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(seeded_session, monkeypatch):
    """FastAPI TestClient wired to the seeded in-memory database."""
    def override_get_db():
        yield seeded_session

    # Prevent lifespan from creating/seeding signal.db on disk during unit tests
    monkeypatch.setattr("app.main.Base.metadata.create_all", lambda **_kw: None)
    monkeypatch.setattr("app.main.seed_database", lambda _db: False)

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _login_phone(client: TestClient, phone_number: str) -> str:
    res = client.post("/auth/verify-otp", json={"phone_number": phone_number, "otp": "123456"})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_users_search_and_contacts_crud(client):
    token = _login_phone(client, "+911234567890")
    headers = {"Authorization": f"Bearer {token}"}

    # Search for Dev (seeded user not yet in Demo's contacts)
    search_empty = client.get("/users/search?q=", headers=headers)
    assert search_empty.status_code == 200
    assert search_empty.json() == []

    search_dev = client.get("/users/search?q=dev", headers=headers)
    assert search_dev.status_code == 200
    results = search_dev.json()
    assert len(results) == 1
    dev_id = results[0]["id"]
    assert results[0]["username"] == "dev"

    # Initial contacts count (5 seeded for demo user)
    initial_contacts = client.get("/contacts", headers=headers).json()
    assert len(initial_contacts) == 5

    # Cannot add yourself
    self_res = client.post("/contacts", headers=headers, json={"username": "aryan"})
    assert self_res.status_code == 400

    # Add Dev by user ID
    added = client.post(
        "/contacts",
        headers=headers,
        json={"contact_user_id": dev_id, "nickname": "Dev K"},
    )
    assert added.status_code == 201
    contact_id = added.json()["id"]
    assert added.json()["nickname"] == "Dev K"
    assert added.json()["contact_user"]["username"] == "dev"

    # Duplicate contact fails with 409
    dup = client.post("/contacts", headers=headers, json={"username": "dev"})
    assert dup.status_code == 409

    # Delete contact
    deleted = client.delete(f"/contacts/{contact_id}", headers=headers)
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True

    # Deleting again returns 404
    assert client.delete(f"/contacts/{contact_id}", headers=headers).status_code == 404


def test_seeded_conversations_sorting_unread_and_status(client):
    token = _login_phone(client, "+911234567890")
    headers = {"Authorization": f"Bearer {token}"}

    res = client.get("/conversations", headers=headers)
    assert res.status_code == 200
    convs = res.json()
    assert len(convs) == 6

    # Sorted by last_activity_at descending (Priya chat is most recent: 4 mins ago)
    activities = [c["last_activity_at"] for c in convs]
    assert activities == sorted(activities, reverse=True)

    by_label = {}
    for c in convs:
        label = c["name"] if c["type"] == "group" else c["other_user"]["username"]
        by_label[label] = c

    # Mixed unread counts
    assert by_label["priya"]["unread_count"] == 2
    assert by_label["kabir"]["unread_count"] == 1
    assert by_label["rohan"]["unread_count"] == 0
    assert by_label["maya"]["unread_count"] == 0
    assert by_label["CS Study Group"]["unread_count"] == 1
    assert by_label["Weekend Hackathon"]["unread_count"] == 0

    # Mixed message statuses on last outgoing messages
    assert by_label["rohan"]["last_message"]["status"] == "delivered"
    assert by_label["maya"]["last_message"]["status"] == "sent"
    # In Weekend Hackathon, demo's last message was read by Priya & Kabir, delivered to Sneha -> delivered
    assert by_label["Weekend Hackathon"]["last_message"]["status"] == "delivered"

    # Group has admin & members populated
    study_roles = {m["user"]["username"]: m["role"] for m in by_label["CS Study Group"]["members"]}
    assert study_roles["aryan"] == "admin"
    assert study_roles["priya"] == "member"


def test_direct_conversation_get_or_create_and_access_control(client):
    demo_token = _login_phone(client, "+911234567890")
    dev_token = _login_phone(client, "+919855566677")
    demo_headers = {"Authorization": f"Bearer {demo_token}"}
    dev_headers = {"Authorization": f"Bearer {dev_token}"}

    # Find Priya and Dev IDs
    priya = client.get("/users/search?q=priya", headers=demo_headers).json()[0]
    dev = client.get("/users/search?q=dev", headers=demo_headers).json()[0]

    # Existing direct chat with Priya should be reused
    convs = client.get("/conversations", headers=demo_headers).json()
    existing_priya = next(c for c in convs if c["type"] == "direct" and c["other_user"]["id"] == priya["id"])

    reused = client.post("/conversations/direct", headers=demo_headers, json={"user_id": priya["id"]})
    assert reused.status_code == 200
    assert reused.json()["id"] == existing_priya["id"]

    # Non-member Dev cannot read Demo <-> Priya conversation
    forbidden = client.get(f"/conversations/{existing_priya['id']}", headers=dev_headers)
    assert forbidden.status_code == 403

    # Create new direct chat with Dev, then calling again returns the same ID
    created1 = client.post("/conversations/direct", headers=demo_headers, json={"user_id": dev["id"]})
    assert created1.status_code == 200
    created2 = client.post("/conversations/direct", headers=demo_headers, json={"user_id": dev["id"]})
    assert created2.status_code == 200
    assert created1.json()["id"] == created2.json()["id"]
    assert created1.json()["direct_key"] is not None


def test_messages_before_id_pagination(client):
    token = _login_phone(client, "+911234567890")
    headers = {"Authorization": f"Bearer {token}"}

    convs = client.get("/conversations", headers=headers).json()
    priya_chat = next(c for c in convs if c["type"] == "direct" and c["other_user"]["username"] == "priya")
    conv_id = priya_chat["id"]

    # Priya chat has 5 seeded messages; paginate with limit=2
    page1 = client.get(f"/conversations/{conv_id}/messages?limit=2", headers=headers)
    assert page1.status_code == 200
    p1 = page1.json()
    assert p1["has_more"] is True
    assert len(p1["items"]) == 2
    assert p1["items"][0]["id"] < p1["items"][1]["id"]

    page2 = client.get(
        f"/conversations/{conv_id}/messages?limit=2&before_id={p1['items'][0]['id']}",
        headers=headers,
    )
    assert page2.status_code == 200
    p2 = page2.json()
    assert p2["has_more"] is True
    assert len(p2["items"]) == 2
    assert p2["items"][1]["id"] < p1["items"][0]["id"]

    page3 = client.get(
        f"/conversations/{conv_id}/messages?limit=2&before_id={p2['items'][0]['id']}",
        headers=headers,
    )
    assert page3.status_code == 200
    p3 = page3.json()
    assert p3["has_more"] is False
    assert len(p3["items"]) == 1

    # Reassembling p3 + p2 + p1 yields all 5 unique messages in ascending order
    all_ids = [m["id"] for m in (p3["items"] + p2["items"] + p1["items"])]
    assert len(all_ids) == 5
    assert all_ids == sorted(all_ids)
