from uuid import uuid4

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.security import utc_now
from app.models.conversation import Conversation, ConversationMember
from app.models.message import Message
from app.models.user import User
from app.schemas.conversation import (
    ConversationOut,
    ConversationUpdateIn,
    GroupCreateIn,
)
from app.schemas.message import MessageOut
from app.services.conversation_service import (
    _load_conversation_full,
    _user_label,
    build_conversation_out,
    require_active_member,
    serialize_message,
)


def _require_group_member(
    db: Session,
    conversation_id: int,
    user_id: int,
) -> tuple[Conversation, ConversationMember]:
    conv, membership = require_active_member(db, conversation_id, user_id)
    if conv.type != "group":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This action is only supported for group conversations",
        )
    return conv, membership


def _require_group_admin(
    db: Session,
    conversation_id: int,
    user_id: int,
) -> tuple[Conversation, ConversationMember]:
    conv, membership = _require_group_member(db, conversation_id, user_id)
    if membership.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only group admins can perform this action",
        )
    return conv, membership


def _insert_system_message(db: Session, conversation: Conversation, body: str) -> Message:
    now = utc_now()
    msg = Message(
        conversation_id=conversation.id,
        sender_id=None,
        client_id=f"sys-{uuid4().hex}",
        type="system",
        body=body,
        created_at=now,
    )
    db.add(msg)
    db.flush()
    conversation.last_message_id = msg.id
    conversation.last_activity_at = now
    return msg


def _load_system_message_out(db: Session, message_id: int) -> MessageOut:
    msg = db.scalar(
        select(Message)
        .options(
            joinedload(Message.sender),
            selectinload(Message.receipts),
            selectinload(Message.reactions),
            joinedload(Message.reply_to).joinedload(Message.sender),
        )
        .where(Message.id == message_id)
    )
    return serialize_message(msg)


def _build_per_member_conversation_updates(
    db: Session,
    conversation_id: int,
) -> dict[int, dict]:
    """Build per-member ConversationOut payloads (since unread_count is per member)."""
    full_conv = _load_conversation_full(db, conversation_id)
    payloads: dict[int, dict] = {}
    for member in full_conv.members:
        if member.left_at is None:
            conv_out = build_conversation_out(db, full_conv, member.user_id, member)
            payloads[member.user_id] = conv_out.model_dump(mode="json")
    return payloads


def create_group(
    db: Session,
    current_user: User,
    payload: GroupCreateIn,
) -> tuple[ConversationOut, dict[int, dict], MessageOut]:
    """Create a new group with current_user as admin and insert a creation system message."""
    cleaned_name = payload.name.strip()
    if not cleaned_name:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Group name cannot be empty",
        )

    other_ids = list(dict.fromkeys(uid for uid in payload.member_ids if uid != current_user.id))
    if other_ids:
        existing_users = set(
            db.scalars(select(User.id).where(User.id.in_(other_ids))).all()
        )
        missing = [uid for uid in other_ids if uid not in existing_users]
        if missing:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"User(s) not found: {missing}",
            )

    now = utc_now()
    conv = Conversation(
        type="group",
        name=cleaned_name,
        created_by=current_user.id,
        created_at=now,
        last_activity_at=now,
    )
    db.add(conv)
    db.flush()

    db.add(
        ConversationMember(
            conversation_id=conv.id,
            user_id=current_user.id,
            role="admin",
            joined_at=now,
        )
    )
    for uid in other_ids:
        db.add(
            ConversationMember(
                conversation_id=conv.id,
                user_id=uid,
                role="member",
                joined_at=now,
            )
        )

    sys_msg = _insert_system_message(db, conv, f"{_user_label(current_user)} created the group")
    db.commit()

    full_conv = _load_conversation_full(db, conv.id)
    my_member = next(m for m in full_conv.members if m.user_id == current_user.id)
    my_out = build_conversation_out(db, full_conv, current_user.id, my_member)
    updates = _build_per_member_conversation_updates(db, conv.id)
    sys_msg_out = _load_system_message_out(db, sys_msg.id)
    return my_out, updates, sys_msg_out


def update_group(
    db: Session,
    current_user: User,
    conversation_id: int,
    payload: ConversationUpdateIn,
) -> tuple[ConversationOut, dict[int, dict], MessageOut | None]:
    """Rename a group or update its avatar (admins only)."""
    conv, my_member = _require_group_admin(db, conversation_id, current_user.id)
    updates_data = payload.model_dump(exclude_unset=True)

    sys_msg_id: int | None = None
    if "name" in updates_data and updates_data["name"] is not None:
        cleaned_name = updates_data["name"].strip()
        if not cleaned_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Group name cannot be blank",
            )
        if cleaned_name != conv.name:
            conv.name = cleaned_name
            sys_msg = _insert_system_message(
                db,
                conv,
                f'{_user_label(current_user)} renamed the group to "{cleaned_name}"',
            )
            sys_msg_id = sys_msg.id

    if "avatar_url" in updates_data:
        conv.avatar_url = updates_data["avatar_url"]

    db.commit()

    full_conv = _load_conversation_full(db, conv.id)
    my_out = build_conversation_out(db, full_conv, current_user.id, my_member)
    member_updates = _build_per_member_conversation_updates(db, conv.id)
    sys_msg_out = _load_system_message_out(db, sys_msg_id) if sys_msg_id else None
    return my_out, member_updates, sys_msg_out


def add_members(
    db: Session,
    current_user: User,
    conversation_id: int,
    user_ids: list[int],
) -> tuple[ConversationOut, dict[int, dict], MessageOut]:
    """Add one or more users to a group (admins only)."""
    conv, my_member = _require_group_admin(db, conversation_id, current_user.id)
    unique_ids = list(dict.fromkeys(user_ids))

    users = list(db.scalars(select(User).where(User.id.in_(unique_ids))).all())
    users_by_id = {u.id: u for u in users}
    missing = [uid for uid in unique_ids if uid not in users_by_id]
    if missing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"User(s) not found: {missing}",
        )

    existing_rows = list(
        db.scalars(
            select(ConversationMember).where(
                ConversationMember.conversation_id == conversation_id,
                ConversationMember.user_id.in_(unique_ids),
            )
        ).all()
    )
    existing_by_uid = {m.user_id: m for m in existing_rows}

    added_names: list[str] = []
    now = utc_now()

    for uid in unique_ids:
        existing = existing_by_uid.get(uid)
        if existing is not None:
            if existing.left_at is None:
                continue  # Already an active member
            # Re-add a member who previously left or was removed
            existing.left_at = None
            existing.role = "member"
            existing.joined_at = now
        else:
            db.add(
                ConversationMember(
                    conversation_id=conversation_id,
                    user_id=uid,
                    role="member",
                    joined_at=now,
                )
            )
        added_names.append(_user_label(users_by_id[uid]))

    if not added_names:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Selected user(s) are already members of this group",
        )

    names_text = ", ".join(added_names)
    sys_msg = _insert_system_message(db, conv, f"{_user_label(current_user)} added {names_text}")
    db.commit()

    full_conv = _load_conversation_full(db, conv.id)
    my_out = build_conversation_out(db, full_conv, current_user.id, my_member)
    member_updates = _build_per_member_conversation_updates(db, conv.id)
    sys_msg_out = _load_system_message_out(db, sys_msg.id)
    return my_out, member_updates, sys_msg_out


def set_disappearing_timer(
    db: Session,
    current_user: User,
    conversation_id: int,
    seconds: int | None,
) -> tuple[ConversationOut, dict[int, dict], MessageOut]:
    """Configure disappearing message timer for a direct or group conversation."""
    conv, my_member = require_active_member(db, conversation_id, current_user.id)
    if conv.type == "group" and my_member.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only group admins can change disappearing messages",
        )

    conv.disappearing_seconds = seconds
    if seconds is None:
        body = f"{_user_label(current_user)} turned off disappearing messages"
    elif seconds < 60:
        body = f"{_user_label(current_user)} set disappearing messages to {seconds}s"
    elif seconds < 3600:
        body = f"{_user_label(current_user)} set disappearing messages to {seconds // 60}m"
    else:
        body = f"{_user_label(current_user)} set disappearing messages to {seconds // 3600}h"

    sys_msg = _insert_system_message(db, conv, body)
    db.commit()

    full_conv = _load_conversation_full(db, conv.id)
    my_out = build_conversation_out(db, full_conv, current_user.id, my_member)
    member_updates = _build_per_member_conversation_updates(db, conv.id)
    sys_msg_out = _load_system_message_out(db, sys_msg.id)
    return my_out, member_updates, sys_msg_out


def remove_or_leave_member(
    db: Session,
    current_user: User,
    conversation_id: int,
    target_user_id: int,
) -> tuple[dict[int, dict], int, MessageOut]:
    """Leave the group (self) or remove another member (admins only)."""
    conv, my_member = _require_group_member(db, conversation_id, current_user.id)
    is_self_leave = target_user_id == current_user.id

    if not is_self_leave and my_member.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only group admins can remove other members",
        )

    target_member = db.scalar(
        select(ConversationMember)
        .options(joinedload(ConversationMember.user))
        .where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == target_user_id,
            ConversationMember.left_at.is_(None),
        )
    )
    if target_member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active group member not found",
        )

    now = utc_now()
    target_member.left_at = now

    # If the last admin is leaving, promote the longest-standing active member
    if target_member.role == "admin":
        remaining_admins = db.scalars(
            select(ConversationMember).where(
                ConversationMember.conversation_id == conversation_id,
                ConversationMember.user_id != target_user_id,
                ConversationMember.left_at.is_(None),
                ConversationMember.role == "admin",
            )
        ).all()
        if not remaining_admins:
            successor = db.scalar(
                select(ConversationMember)
                .where(
                    ConversationMember.conversation_id == conversation_id,
                    ConversationMember.user_id != target_user_id,
                    ConversationMember.left_at.is_(None),
                )
                .order_by(ConversationMember.joined_at.asc(), ConversationMember.id.asc())
                .limit(1)
            )
            if successor is not None:
                successor.role = "admin"

    if is_self_leave:
        body = f"{_user_label(current_user)} left the group"
    else:
        body = f"{_user_label(current_user)} removed {_user_label(target_member.user)}"

    sys_msg = _insert_system_message(db, conv, body)
    db.commit()

    member_updates = _build_per_member_conversation_updates(db, conv.id)
    sys_msg_out = _load_system_message_out(db, sys_msg.id)
    return member_updates, target_user_id, sys_msg_out


def update_member_role(
    db: Session,
    current_user: User,
    conversation_id: int,
    target_user_id: int,
    role: str,
) -> tuple[ConversationOut, dict[int, dict], MessageOut | None]:
    """Promote a member to admin or demote an admin to member (admins only)."""
    conv, my_member = _require_group_admin(db, conversation_id, current_user.id)

    target_member = db.scalar(
        select(ConversationMember)
        .options(joinedload(ConversationMember.user))
        .where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == target_user_id,
            ConversationMember.left_at.is_(None),
        )
    )
    if target_member is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Active group member not found",
        )

    if target_member.role == role:
        full_conv = _load_conversation_full(db, conv.id)
        my_out = build_conversation_out(db, full_conv, current_user.id, my_member)
        return my_out, _build_per_member_conversation_updates(db, conv.id), None

    if role == "member":
        other_admins = db.scalars(
            select(ConversationMember).where(
                ConversationMember.conversation_id == conversation_id,
                ConversationMember.user_id != target_user_id,
                ConversationMember.left_at.is_(None),
                ConversationMember.role == "admin",
            )
        ).all()
        if not other_admins:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Group must have at least one admin",
            )

    target_member.role = role
    action_text = (
        f"{_user_label(current_user)} made {_user_label(target_member.user)} an admin"
        if role == "admin"
        else f"{_user_label(current_user)} removed admin from {_user_label(target_member.user)}"
    )
    sys_msg = _insert_system_message(db, conv, action_text)
    db.commit()

    full_conv = _load_conversation_full(db, conv.id)
    my_out = build_conversation_out(db, full_conv, current_user.id, my_member)
    member_updates = _build_per_member_conversation_updates(db, conv.id)
    sys_msg_out = _load_system_message_out(db, sys_msg.id)
    return my_out, member_updates, sys_msg_out


def set_disappearing_timer(
    db: Session,
    current_user: User,
    conversation_id: int,
    seconds: int | None,
) -> tuple[ConversationOut, dict[int, dict], MessageOut]:
    """Configure disappearing message timer for a direct or group conversation."""
    conv, my_member = require_active_member(db, conversation_id, current_user.id)
    if conv.type == "group" and my_member.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only group admins can change disappearing messages",
        )

    conv.disappearing_seconds = seconds
    if seconds is None:
        body = f"{_user_label(current_user)} turned off disappearing messages"
    elif seconds < 60:
        body = f"{_user_label(current_user)} set disappearing messages to {seconds}s"
    elif seconds < 3600:
        body = f"{_user_label(current_user)} set disappearing messages to {seconds // 60}m"
    else:
        body = f"{_user_label(current_user)} set disappearing messages to {seconds // 3600}h"

    sys_msg = _insert_system_message(db, conv, body)
    db.commit()

    full_conv = _load_conversation_full(db, conv.id)
    my_out = build_conversation_out(db, full_conv, current_user.id, my_member)
    member_updates = _build_per_member_conversation_updates(db, conv.id)
    sys_msg_out = _load_system_message_out(db, sys_msg.id)
    return my_out, member_updates, sys_msg_out
