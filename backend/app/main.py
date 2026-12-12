from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

import app.models  # noqa: F401 - ensures all ORM models register on Base.metadata
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine, ensure_sqlite_columns
from app.routers import auth, contacts, conversations, sync, uploads, users, ws
from app.seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Create database tables, apply lightweight SQLite column upgrades, and seed demo data."""
    Base.metadata.create_all(bind=engine)
    ensure_sqlite_columns(engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(title="Signal Clone API", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

uploads.UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(uploads.UPLOAD_DIR)), name="uploads")

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(contacts.router)
app.include_router(conversations.router)
app.include_router(sync.router)
app.include_router(uploads.router)
app.include_router(ws.router)


@app.get("/health", tags=["health"])
def health_check():
    """Simple liveness endpoint to confirm the backend is running."""
    return {"status": "ok"}
