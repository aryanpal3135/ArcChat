from datetime import datetime, timedelta, timezone
from typing import Any

import jwt

from app.core.config import settings


def utc_now() -> datetime:
    """Return the current UTC datetime (avoids deprecated naive datetime.utcnow)."""
    return datetime.now(timezone.utc)


def create_access_token(user_id: int) -> str:
    """Create a signed JWT containing the user ID as the 'sub' claim."""
    now = utc_now()
    expire = now + timedelta(minutes=settings.jwt_expire_minutes)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "iat": now,
        "exp": expire,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> int | None:
    """Verify and decode a JWT. Returns user_id if valid, or None if invalid/expired."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
        )
        subject = payload.get("sub")
        if subject is None:
            return None
        return int(subject)
    except (jwt.PyJWTError, ValueError):
        return None
