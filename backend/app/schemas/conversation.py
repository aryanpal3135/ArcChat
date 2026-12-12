from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.message import MessageOut, UserBriefOut


class DirectConversationIn(BaseModel):
    """Request body for POST /conversations/direct."""

    user_id: int


class GroupCreateIn(BaseModel):
    """Request body for POST /conversations/group."""

    name: str = Field(min_length=1, max_length=120)
    member_ids: list[int] = Field(default_factory=list)


class ConversationUpdateIn(BaseModel):
    """Request body for PATCH /conversations/{id}."""

    name: str | None = Field(default=None, min_length=1, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=500)


class GroupMembersAddIn(BaseModel):
    """Request body for POST /conversations/{id}/members."""

    user_ids: list[int] = Field(min_length=1)


class GroupMemberRoleIn(BaseModel):
    """Request body for PATCH /conversations/{id}/members/{user_id}."""

    role: Literal["admin", "member"]


class DisappearingTimerIn(BaseModel):
    """Request body for PATCH /conversations/{id}/disappearing."""

    seconds: int | None = Field(default=None, ge=5, le=604800)


class PinMessageIn(BaseModel):
    """Request body for PATCH /conversations/{id}/pin."""

    message_id: int | None = None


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
    disappearing_seconds: int | None = None
    created_by: int
    last_message_id: int | None = None
    pinned_message_id: int | None = None
    last_activity_at: datetime
    created_at: datetime
    unread_count: int = 0
    last_message: MessageOut | None = None
    pinned_message: MessageOut | None = None
    other_user: UserBriefOut | None = None
    members: list[ConversationMemberOut] = []
