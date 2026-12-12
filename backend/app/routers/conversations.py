from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.models.user import User
from app.realtime.manager import manager
from app.schemas.conversation import (
    ConversationOut,
    ConversationUpdateIn,
    DirectConversationIn,
    DisappearingTimerIn,
    GroupCreateIn,
    GroupMemberRoleIn,
    GroupMembersAddIn,
)
from app.schemas.message import MessageOut, MessagePageOut, ReadUpToIn, ReadUpToOut
from app.services import conversation_service, group_service, message_service

router = APIRouter(prefix="/conversations", tags=["conversations"])


async def _broadcast_group_update(
    member_updates: dict[int, dict],
    sys_msg_out: MessageOut | None = None,
    removed_user_id: int | None = None,
    conversation_id: int | None = None,
) -> None:
    """Push per-user conversation.updated and any system message to active members."""
    for uid, conv_payload in member_updates.items():
        await manager.send_to_user(
            uid,
            "conversation.updated",
            {"conversation": conv_payload},
        )
    if sys_msg_out is not None and member_updates:
        await manager.broadcast_to_users(
            list(member_updates.keys()),
            "message.new",
            {"message": sys_msg_out.model_dump(mode="json")},
        )
    if removed_user_id is not None and conversation_id is not None:
        await manager.send_to_user(
            removed_user_id,
            "conversation.updated",
            {"conversation_id": conversation_id, "removed": True},
        )


@router.get("", response_model=list[ConversationOut])
def list_conversations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return all active chats for the current user sorted by latest activity."""
    return conversation_service.list_conversations(db, current_user)


@router.post("/direct", response_model=ConversationOut)
def get_or_create_direct_conversation(
    payload: DirectConversationIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get or create a 1:1 direct chat with another user."""
    return conversation_service.get_or_create_direct_conversation(
        db, current_user, payload.user_id
    )


@router.post("/group", response_model=ConversationOut, status_code=status.HTTP_201_CREATED)
async def create_group_conversation(
    payload: GroupCreateIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Create a group chat with current_user as admin and notify members."""
    my_out, member_updates, sys_msg_out = group_service.create_group(
        db, current_user, payload
    )
    await _broadcast_group_update(member_updates, sys_msg_out=sys_msg_out)
    return my_out


@router.patch("/{conversation_id}/disappearing", response_model=ConversationOut)
async def set_disappearing_timer(
    conversation_id: int,
    payload: DisappearingTimerIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Set or disable disappearing messages timer for a conversation."""
    my_out, member_updates, sys_msg_out = group_service.set_disappearing_timer(
        db, current_user, conversation_id, payload.seconds
    )
    await _broadcast_group_update(member_updates, sys_msg_out=sys_msg_out)
    return my_out


@router.patch("/{conversation_id}", response_model=ConversationOut)
async def update_group_conversation(
    conversation_id: int,
    payload: ConversationUpdateIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Rename a group or update its avatar (admin only)."""
    my_out, member_updates, sys_msg_out = group_service.update_group(
        db, current_user, conversation_id, payload
    )
    await _broadcast_group_update(member_updates, sys_msg_out=sys_msg_out)
    return my_out


@router.patch("/{conversation_id}/disappearing", response_model=ConversationOut)
async def set_disappearing_timer(
    conversation_id: int,
    payload: DisappearingTimerIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Set or disable disappearing messages timer for a conversation."""
    my_out, member_updates, sys_msg_out = group_service.set_disappearing_timer(
        db, current_user, conversation_id, payload.seconds
    )
    await _broadcast_group_update(member_updates, sys_msg_out=sys_msg_out)
    return my_out


@router.post("/{conversation_id}/members", response_model=ConversationOut)
async def add_group_members(
    conversation_id: int,
    payload: GroupMembersAddIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add members to a group (admin only)."""
    my_out, member_updates, sys_msg_out = group_service.add_members(
        db, current_user, conversation_id, payload.user_ids
    )
    await _broadcast_group_update(member_updates, sys_msg_out=sys_msg_out)
    return my_out


@router.patch("/{conversation_id}/disappearing", response_model=ConversationOut)
async def set_disappearing_timer(
    conversation_id: int,
    payload: DisappearingTimerIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Set or disable disappearing messages timer for a conversation."""
    my_out, member_updates, sys_msg_out = group_service.set_disappearing_timer(
        db, current_user, conversation_id, payload.seconds
    )
    await _broadcast_group_update(member_updates, sys_msg_out=sys_msg_out)
    return my_out


@router.delete("/{conversation_id}/members/{user_id}")
async def remove_or_leave_group_member(
    conversation_id: int,
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Remove a member (admin only) or leave the group (when user_id == me)."""
    member_updates, removed_uid, sys_msg_out = group_service.remove_or_leave_member(
        db, current_user, conversation_id, user_id
    )
    await _broadcast_group_update(
        member_updates,
        sys_msg_out=sys_msg_out,
        removed_user_id=removed_uid,
        conversation_id=conversation_id,
    )
    return {"removed": True, "conversation_id": conversation_id, "user_id": removed_uid}


@router.patch("/{conversation_id}/members/{user_id}", response_model=ConversationOut)
async def update_group_member_role(
    conversation_id: int,
    user_id: int,
    payload: GroupMemberRoleIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Promote or demote a group member's role (admin only)."""
    my_out, member_updates, sys_msg_out = group_service.update_member_role(
        db, current_user, conversation_id, user_id, payload.role
    )
    await _broadcast_group_update(member_updates, sys_msg_out=sys_msg_out)
    return my_out


@router.patch("/{conversation_id}/disappearing", response_model=ConversationOut)
async def set_disappearing_timer(
    conversation_id: int,
    payload: DisappearingTimerIn,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Set or disable disappearing messages timer for a conversation."""
    my_out, member_updates, sys_msg_out = group_service.set_disappearing_timer(
        db, current_user, conversation_id, payload.seconds
    )
    await _broadcast_group_update(member_updates, sys_msg_out=sys_msg_out)
    return my_out


@router.get("/{conversation_id}", response_model=ConversationOut)
def get_conversation(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Get details and members for a conversation."""
    return conversation_service.get_conversation_detail(
        db, current_user, conversation_id
    )


@router.get("/{conversation_id}/messages", response_model=MessagePageOut)
def get_conversation_messages(
    conversation_id: int,
    before_id: int | None = Query(default=None, gt=0),
    limit: int = Query(default=30, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch chronological message history with cursor pagination (before_id)."""
    return conversation_service.get_conversation_messages(
        db, current_user, conversation_id, before_id=before_id, limit=limit
    )


@router.post("/{conversation_id}/read", response_model=ReadUpToOut)
async def mark_conversation_read(
    conversation_id: int,
    payload: ReadUpToIn | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Mark messages read via REST and push live message.status updates to senders."""
    up_to = payload.up_to_message_id if payload else None
    last_read_id, status_events = message_service.mark_read(
        db, current_user.id, conversation_id, up_to
    )
    await manager.push_status_events(status_events)
    return ReadUpToOut(
        conversation_id=conversation_id,
        last_read_message_id=last_read_id,
    )
