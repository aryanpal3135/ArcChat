from datetime import datetime

from pydantic import BaseModel

from app.schemas.message import MessageOut, UserBriefOut


class DirectConversationIn(BaseModel):
    """Request body for POST /conversations/direct."""

    user_id: int


class ConversationMemberOut(BaseModel):
    """Member entry inside a conversation."""

    id: int
    user_id: int
    role: str
    last_read_message_id: int | None = None
    joined_at: datetime
    left_at: datetime | None = None
    user: UserBriefOut


class ConversationOut(BaseModel):
    """Conversation summary/detail returned by GET /conversations and /conversations/{id}."""

    id: int
    type: str
    direct_key: str | None = None
    name: str | None = None
    avatar_url: str | None = None
    created_by: int
    last_message_id: int | None = None
    last_activity_at: datetime
    created_at: datetime
    unread_count: int = 0
    last_message: MessageOut | None = None
    other_user: UserBriefOut | None = None
    members: list[ConversationMemberOut] = []
