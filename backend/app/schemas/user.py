from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class UserOut(BaseModel):
    """Public/authenticated user profile returned by API responses."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    phone_number: str | None = None
    username: str | None = None
    display_name: str
    about: str
    avatar_url: str | None = None
    avatar_color: str
    is_online: bool
    last_seen_at: datetime | None = None
    created_at: datetime


class UserUpdate(BaseModel):
    """Fields the current user can update via PUT /me."""

    display_name: str | None = Field(default=None, min_length=1, max_length=100)
    about: str | None = Field(default=None, max_length=255)
    username: str | None = Field(default=None, min_length=3, max_length=64)
    avatar_url: str | None = Field(default=None, max_length=500)
    avatar_color: str | None = Field(default=None, min_length=1, max_length=32)
