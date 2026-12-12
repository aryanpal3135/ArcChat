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


class MessageReactionOut(BaseModel):
    """Single emoji reaction on a message."""

    user_id: int
    emoji: str


class MessageOut(BaseModel):
    """Message serialized for REST history and conversation previews."""

    id: int
    conversation_id: int
    sender_id: int | None = None
    client_id: str
    type: str
    body: str
    attachment_url: str | None = None
    attachment_name: str | None = None
    attachment_type: str | None = None
    reply_to_id: int | None = None
    reply_to: ReplyPreviewOut | None = None
    expires_at: datetime | None = None
    edited_at: datetime | None = None
    is_deleted: bool = False
    created_at: datetime
    status: str = "sent"
    sender: UserBriefOut | None = None
    reactions: list[MessageReactionOut] = []


class MessagePageOut(BaseModel):
    """Paginated message list for infinite scroll upward via before_id."""

    items: list[MessageOut]
    has_more: bool


class ReadUpToIn(BaseModel):
    """Optional request body for POST /conversations/{id}/read."""

    up_to_message_id: int | None = None


class ReadUpToOut(BaseModel):
    """Response for POST /conversations/{id}/read."""

    conversation_id: int
    last_read_message_id: int | None = None


class SyncOut(BaseModel):
    """Delta sync payload returned by GET /sync?after_message_id=."""

    messages: list[MessageOut]
    latest_message_id: int
    has_more: bool = False
