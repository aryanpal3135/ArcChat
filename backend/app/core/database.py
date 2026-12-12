from datetime import timezone

from sqlalchemy import DateTime, TypeDecorator, create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.core.config import settings


class UTCDateTime(TypeDecorator):
    """Stores UTC datetimes in SQLite and always restores timezone.utc on read."""

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

    def process_result_value(self, value, dialect):
        if value is None:
            return None
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)

# SQLite only allows one thread per connection by default; check_same_thread=False
# lets FastAPI share the connection pool safely across async request workers.
connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}

engine = create_engine(settings.database_url, connect_args=connect_args)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@event.listens_for(Engine, "connect")
def enable_sqlite_foreign_keys(dbapi_connection, _connection_record):
    """SQLite disables foreign key checks by default; enable them on every connection."""
    if settings.database_url.startswith("sqlite"):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def ensure_sqlite_columns(target_engine: Engine) -> None:
    """Safely add new nullable columns to existing SQLite databases without data loss."""
    migrations = {
        "conversations": [
            ("disappearing_seconds", "INTEGER"),
            ("pinned_message_id", "INTEGER"),
        ],
        "messages": [
            ("attachment_url", "VARCHAR(500)"),
            ("attachment_name", "VARCHAR(255)"),
            ("attachment_type", "VARCHAR(120)"),
            ("edited_at", "DATETIME"),
            ("is_deleted", "BOOLEAN NOT NULL DEFAULT 0"),
        ],
    }
    with target_engine.begin() as conn:
        for table, columns in migrations.items():
            existing = {
                row[1]
                for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            }
            for col_name, col_type in columns:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_type}"))


class Base(DeclarativeBase):
    """Shared base class for all SQLAlchemy ORM models."""
    pass
