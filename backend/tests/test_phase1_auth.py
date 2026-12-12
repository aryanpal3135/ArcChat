import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401
from app.core.database import Base
from app.core.deps import get_db
from app.main import app
from app.models import Contact, User


@pytest.fixture()
def db_session():
    """Create an isolated in-memory SQLite database for each test."""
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
        yield session, engine
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client(db_session, monkeypatch):
    """FastAPI TestClient wired to the isolated in-memory database."""
    session, _engine = db_session

    def override_get_db():
        yield session

    monkeypatch.setattr("app.main.Base.metadata.create_all", lambda **_kw: None)
    monkeypatch.setattr("app.main.seed_database", lambda _db: False)

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def test_all_tables_and_constraints_exist(db_session):
    session, engine = db_session
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    expected = {
        "users",
        "contacts",
        "conversations",
        "conversation_members",
        "messages",
        "message_receipts",
    }
    assert expected.issubset(tables)

    # Verify unique constraint on contacts(owner_id, contact_user_id)
    u1 = User(phone_number="+911111111111", display_name="User One")
    u2 = User(phone_number="+912222222222", display_name="User Two")
    session.add_all([u1, u2])
    session.commit()

    session.add(Contact(owner_id=u1.id, contact_user_id=u2.id))
    session.commit()

    session.add(Contact(owner_id=u1.id, contact_user_id=u2.id))
    with pytest.raises(IntegrityError):
        session.commit()
    session.rollback()


def test_health_and_cors(client):
    res = client.get("/health", headers={"Origin": "http://localhost:3000"})
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}
    assert res.headers.get("access-control-allow-origin") == "http://localhost:3000"


def test_request_otp_validation(client):
    res_bad = client.post("/auth/request-otp", json={})
    assert res_bad.status_code == 422

    res_phone = client.post("/auth/request-otp", json={"phone_number": "+911234567890"})
    assert res_phone.status_code == 200
    assert "123456" in res_phone.json()["message"]

    res_user = client.post("/auth/request-otp", json={"username": "Alice"})
    assert res_user.status_code == 200


def test_verify_otp_creates_and_reuses_user(client):
    # Wrong OTP should fail
    bad = client.post(
        "/auth/verify-otp",
        json={"phone_number": "+911234567890", "otp": "000000"},
    )
    assert bad.status_code == 400

    # First login creates user -> is_new_user=True
    first = client.post(
        "/auth/verify-otp",
        json={"phone_number": "+911234567890", "otp": "123456"},
    )
    assert first.status_code == 200
    body1 = first.json()
    assert body1["is_new_user"] is True
    assert body1["token_type"] == "bearer"
    assert body1["user"]["phone_number"] == "+911234567890"
    token = body1["access_token"]

    # Second login with same phone -> is_new_user=False and same id
    second = client.post(
        "/auth/verify-otp",
        json={"phone_number": "+911234567890", "otp": "123456"},
    )
    assert second.status_code == 200
    body2 = second.json()
    assert body2["is_new_user"] is False
    assert body2["user"]["id"] == body1["user"]["id"]

    # Protected /me works with token and rejects missing/invalid token
    assert client.get("/me").status_code == 401
    assert client.get("/me", headers={"Authorization": "Bearer invalid.jwt.here"}).status_code == 401

    me = client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["id"] == body1["user"]["id"]


def test_update_me_and_username_uniqueness(client):
    res1 = client.post("/auth/verify-otp", json={"username": "Alice", "otp": "123456"})
    token1 = res1.json()["access_token"]
    assert res1.json()["user"]["username"] == "alice"

    res2 = client.post("/auth/verify-otp", json={"username": "bob", "otp": "123456"})
    token2 = res2.json()["access_token"]

    # Update profile for Alice
    updated = client.put(
        "/me",
        headers={"Authorization": f"Bearer {token1}"},
        json={"display_name": "Alice Cooper", "about": "Online now", "avatar_color": "teal"},
    )
    assert updated.status_code == 200
    assert updated.json()["display_name"] == "Alice Cooper"
    assert updated.json()["about"] == "Online now"
    assert updated.json()["avatar_color"] == "teal"

    # Blank display_name should fail
    blank = client.put(
        "/me",
        headers={"Authorization": f"Bearer {token1}"},
        json={"display_name": "   "},
    )
    assert blank.status_code == 400

    # Bob cannot take Alice's username
    conflict = client.put(
        "/me",
        headers={"Authorization": f"Bearer {token2}"},
        json={"username": "alice"},
    )
    assert conflict.status_code == 409
