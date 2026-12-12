from datetime import datetime

from pydantic import BaseModel, ConfigDict


class UserBriefOut(BaseModel):
    """Lightweight user summary embedded inside messages and member lists."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    phone_number: str | None = None
    username: str | None = None
    display_name: str
    avatar_url: str | None = None
    avatar_color: str
    is_online: bool
    last_seen_at: datetime | None = None


class ReplyPreviewOut(BaseModel):
    """Compact preview of the message being replied to."""

    id: int
    sender_id: int | None = None
    sender_name: str
    body: str


class MessageOut(BaseModel):
    """Message serialized for REST history and conversation previews."""

    id: int
    conversation_id: int
    sender_id: int | None = None
    client_id: str
    type: str
    body: str
    reply_to_id: int | None = None
    reply_to: ReplyPreviewOut | None = None
    expires_at: datetime | None = None
    created_at: datetime
    status: str = "sent"
    sender: UserBriefOut | None = None


class MessagePageOut(BaseModel):
    """Paginated message list for infinite scroll upward via before_id."""

    items: list[MessageOut]
    has_more: bool
