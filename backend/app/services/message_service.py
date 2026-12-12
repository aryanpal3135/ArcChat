from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.security import utc_now
from app.models.conversation import Conversation, ConversationMember
from app.models.message import Message, MessageReceipt
from app.models.user import User
from app.schemas.message import MessageOut, SyncOut
from app.services.conversation_service import (
    compute_message_status,
    require_active_member,
    serialize_message,
)


def _load_message_full(db: Session, message_id: int) -> Message:
    stmt = (
        select(Message)
        .options(
            joinedload(Message.sender),
            selectinload(Message.receipts),
            joinedload(Message.reply_to).joinedload(Message.sender),
        )
        .where(Message.id == message_id)
    )
    return db.scalar(stmt)


def get_active_member_ids(db: Session, conversation_id: int) -> list[int]:
    """Return user IDs of all active members currently in the conversation."""
    stmt = select(ConversationMember.user_id).where(
        ConversationMember.conversation_id == conversation_id,
        ConversationMember.left_at.is_(None),
    )
    return list(db.scalars(stmt).all())


def get_presence_peer_ids(db: Session, user_id: int) -> list[int]:
    """Return all distinct users who share at least one active conversation with user_id."""
    my_conv_ids = select(ConversationMember.conversation_id).where(
        ConversationMember.user_id == user_id,
        ConversationMember.left_at.is_(None),
    )
    stmt = (
        select(ConversationMember.user_id)
        .where(
            ConversationMember.conversation_id.in_(my_conv_ids),
            ConversationMember.user_id != user_id,
            ConversationMember.left_at.is_(None),
        )
        .distinct()
    )
    return list(db.scalars(stmt).all())


def set_user_presence(db: Session, user_id: int, is_online: bool) -> dict:
    """Update a user's online flag (and last_seen_at when going offline)."""
    user = db.get(User, user_id)
    if user is None:
        return {"user_id": user_id, "is_online": False, "last_seen_at": None}

    user.is_online = is_online
    if not is_online:
        user.last_seen_at = utc_now()
    db.commit()
    db.refresh(user)

    return {
        "user_id": user.id,
        "is_online": user.is_online,
        "last_seen_at": user.last_seen_at.isoformat() if user.last_seen_at else None,
    }


def send_message(
    db: Session,
    sender: User,
    conversation_id: int,
    client_id: str,
    body: str,
    reply_to_id: int | None = None,
) -> tuple[MessageOut, list[int], bool]:
    """Save a text message idempotently (by sender_id + client_id) and create receipts.

    Returns (serialized_message, active_member_ids, already_existed).
    """
    cleaned_client_id = client_id.strip()
    cleaned_body = body.strip()
    if not cleaned_client_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="client_id is required")
    if not cleaned_body:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Message body cannot be empty")

    conversation, membership = require_active_member(db, conversation_id, sender.id)
    active_member_ids = get_active_member_ids(db, conversation_id)

    # Idempotency: if this client_id was already saved for this sender, return it without duplicating
    existing = db.scalar(
        select(Message).where(
            Message.sender_id == sender.id,
            Message.client_id == cleaned_client_id,
        )
    )
    if existing is not None:
        full_existing = _load_message_full(db, existing.id)
        return serialize_message(full_existing), active_member_ids, True

    if reply_to_id is not None:
        reply_target = db.get(Message, reply_to_id)
        if reply_target is None or reply_target.conversation_id != conversation_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Replied-to message not found in this conversation",
            )

    now = utc_now()
    message = Message(
        conversation_id=conversation_id,
        sender_id=sender.id,
        client_id=cleaned_client_id,
        type="text",
        body=cleaned_body,
        reply_to_id=reply_to_id,
        created_at=now,
    )
    db.add(message)
    db.flush()

    # Create one pending receipt per other active member
    for uid in active_member_ids:
        if uid != sender.id:
            db.add(MessageReceipt(message_id=message.id, user_id=uid))

    # Sender has automatically read their own sent message
    if membership.last_read_message_id is None or message.id > membership.last_read_message_id:
        membership.last_read_message_id = message.id

    conversation.last_message_id = message.id
    conversation.last_activity_at = now
    db.commit()

    full_msg = _load_message_full(db, message.id)
    return serialize_message(full_msg), active_member_ids, False


def mark_delivered(db: Session, user_id: int, message_ids: list[int]) -> list[dict]:
    """Mark receipts as delivered for user_id and return forward status-change events."""
    unique_ids = list({mid for mid in message_ids if isinstance(mid, int) and mid > 0})
    if not unique_ids:
        return []

    stmt = (
        select(MessageReceipt)
        .options(joinedload(MessageReceipt.message).selectinload(Message.receipts))
        .where(
            MessageReceipt.user_id == user_id,
            MessageReceipt.message_id.in_(unique_ids),
            MessageReceipt.delivered_at.is_(None),
        )
    )
    receipts = list(db.scalars(stmt).unique().all())
    if not receipts:
        return []

    now = utc_now()
    status_events: list[dict] = []

    for receipt in receipts:
        msg = receipt.message
        before_status = compute_message_status(msg)
        receipt.delivered_at = now
        after_status = compute_message_status(msg)

        if after_status != before_status and msg.sender_id is not None:
            status_events.append(
                {
                    "message_id": msg.id,
                    "conversation_id": msg.conversation_id,
                    "status": after_status,
                    "user_id": user_id,
                    "sender_id": msg.sender_id,
                }
            )

    db.commit()
    return status_events


def mark_pending_delivered_on_connect(db: Session, user_id: int) -> list[dict]:
    """When a user connects via WebSocket, deliver all pending messages in active chats."""
    stmt = (
        select(MessageReceipt.message_id)
        .join(Message, Message.id == MessageReceipt.message_id)
        .join(
            ConversationMember,
            (ConversationMember.conversation_id == Message.conversation_id)
            & (ConversationMember.user_id == user_id),
        )
        .where(
            MessageReceipt.user_id == user_id,
            MessageReceipt.delivered_at.is_(None),
            ConversationMember.left_at.is_(None),
        )
    )
    pending_ids = list(db.scalars(stmt).all())
    return mark_delivered(db, user_id, pending_ids)


def mark_read(
    db: Session,
    user_id: int,
    conversation_id: int,
    up_to_message_id: int | None = None,
) -> tuple[int | None, list[dict]]:
    """Advance read cursor and mark receipts read up to up_to_message_id (or latest)."""
    _conv, membership = require_active_member(db, conversation_id, user_id)

    # Resolve the highest real message ID in this conversation up to the requested cursor
    target_query = select(func.max(Message.id)).where(Message.conversation_id == conversation_id)
    if up_to_message_id is not None:
        target_query = target_query.where(Message.id <= up_to_message_id)

    target_msg_id = db.scalar(target_query)
    if target_msg_id is None:
        return membership.last_read_message_id, []

    if membership.last_read_message_id is None or target_msg_id > membership.last_read_message_id:
        membership.last_read_message_id = target_msg_id

    stmt = (
        select(MessageReceipt)
        .join(Message, Message.id == MessageReceipt.message_id)
        .options(joinedload(MessageReceipt.message).selectinload(Message.receipts))
        .where(
            MessageReceipt.user_id == user_id,
            Message.conversation_id == conversation_id,
            Message.id <= target_msg_id,
            MessageReceipt.read_at.is_(None),
        )
    )
    receipts = list(db.scalars(stmt).unique().all())

    now = utc_now()
    status_events: list[dict] = []

    for receipt in receipts:
        msg = receipt.message
        before_status = compute_message_status(msg)
        if receipt.delivered_at is None:
            receipt.delivered_at = now
        receipt.read_at = now
        after_status = compute_message_status(msg)

        if after_status != before_status and msg.sender_id is not None:
            status_events.append(
                {
                    "message_id": msg.id,
                    "conversation_id": msg.conversation_id,
                    "status": after_status,
                    "user_id": user_id,
                    "sender_id": msg.sender_id,
                }
            )

    db.commit()
    return membership.last_read_message_id, status_events


def sync_after_message(
    db: Session,
    user_id: int,
    after_message_id: int,
    limit: int = 500,
) -> SyncOut:
    """Return all messages newer than after_message_id across the user's active chats."""
    conv_ids = list(
        db.scalars(
            select(ConversationMember.conversation_id).where(
                ConversationMember.user_id == user_id,
                ConversationMember.left_at.is_(None),
            )
        ).all()
    )
    if not conv_ids:
        return SyncOut(messages=[], latest_message_id=after_message_id, has_more=False)

    stmt = (
        select(Message)
        .options(
            joinedload(Message.sender),
            selectinload(Message.receipts),
            joinedload(Message.reply_to).joinedload(Message.sender),
        )
        .where(
            Message.conversation_id.in_(conv_ids),
            Message.id > after_message_id,
        )
        .order_by(Message.id.asc())
        .limit(limit + 1)
    )
    rows = list(db.scalars(stmt).unique().all())
    has_more = len(rows) > limit
    page_rows = rows[:limit]
    latest_id = page_rows[-1].id if page_rows else after_message_id

    return SyncOut(
        messages=[serialize_message(msg) for msg in page_rows],
        latest_message_id=latest_id,
        has_more=has_more,
    )
