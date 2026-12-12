from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

import app.models  # noqa: F401 - ensures all ORM models register on Base.metadata
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.routers import auth, contacts, conversations, sync, users, ws
from app.seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Create database tables and seed demo data (if empty) on startup."""
    Base.metadata.create_all(bind=engine)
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

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(contacts.router)
app.include_router(conversations.router)
app.include_router(sync.router)
app.include_router(ws.router)


@app.get("/health", tags=["health"])
def health_check():
    """Simple liveness endpoint to confirm the backend is running."""
    return {"status": "ok"}
