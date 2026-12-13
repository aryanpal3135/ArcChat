from datetime import timezone

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.security import utc_now
from app.models.conversation import Conversation, ConversationMember
from app.models.message import Message, MessageDeletion
from app.models.user import User
from app.schemas.conversation import ConversationMemberOut, ConversationOut
from app.schemas.message import (
    MessageOut,
    MessagePageOut,
    MessageReactionOut,
    ReplyPreviewOut,
    UserBriefOut,
)


def _user_label(user: User | None) -> str:
    if user is None:
        return "System"
    return user.display_name or user.username or user.phone_number or f"User {user.id}"


def compute_message_status(message: Message) -> str:
    """Derive sender-side status from message_receipts.

    Works uniformly for direct (1 receipt) and group (N receipts) chats:
    a message is 'delivered' or 'read' only when ALL recipients have reached that state.
    """
    if message.type == "system":
        return "sent"

    receipts = message.receipts
    if not receipts:
        return "sent"

    if all(r.read_at is not None for r in receipts):
        return "read"
    if all(r.delivered_at is not None for r in receipts):
        return "delivered"
    return "sent"


def _is_message_expired(message: Message, now=None) -> bool:
    if message.expires_at is None:
        return False
    current = now or utc_now()
    exp = (
        message.expires_at
        if message.expires_at.tzinfo is not None
        else message.expires_at.replace(tzinfo=timezone.utc)
    )
    return exp <= current


def serialize_message(message: Message) -> MessageOut:
    """Convert an ORM Message (with sender, receipts, reactions, reply_to loaded) to MessageOut."""
    reply_preview = None
    if not message.is_deleted and message.reply_to is not None:
        reply_preview = ReplyPreviewOut(
            id=message.reply_to.id,
            sender_id=message.reply_to.sender_id,
            sender_name=_user_label(message.reply_to.sender),
            body=(
                "This message was deleted"
                if message.reply_to.is_deleted
                else (message.reply_to.body or message.reply_to.attachment_name or "Attachment")
            ),
        )

    reactions_out = (
        []
        if message.is_deleted
        else [
            MessageReactionOut(user_id=r.user_id, emoji=r.emoji)
            for r in sorted(message.reactions, key=lambda item: item.id)
        ]
    )

    return MessageOut(
        id=message.id,
        conversation_id=message.conversation_id,
        sender_id=message.sender_id,
        client_id=message.client_id,
        type=message.type,
        body="This message was deleted" if message.is_deleted else message.body,
        attachment_url=None if message.is_deleted else message.attachment_url,
        attachment_name=None if message.is_deleted else message.attachment_name,
        attachment_type=None if message.is_deleted else message.attachment_type,
        reply_to_id=None if message.is_deleted else message.reply_to_id,
        reply_to=reply_preview,
        expires_at=message.expires_at,
        edited_at=message.edited_at,
        is_deleted=message.is_deleted,
        created_at=message.created_at,
        status=compute_message_status(message),
        sender=UserBriefOut.model_validate(message.sender) if message.sender else None,
        reactions=reactions_out,
    )


def require_active_member(
    db: Session,
    conversation_id: int,
    user_id: int,
) -> tuple[Conversation, ConversationMember]:
    """Verify the conversation exists and the user is currently an active member."""
    conversation = db.get(Conversation, conversation_id)
    if conversation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found",
        )

    membership = db.scalar(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == user_id,
            ConversationMember.left_at.is_(None),
        )
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this conversation",
        )
    return conversation, membership


def _batch_unread_counts(db: Session, user_id: int, conversation_ids: list[int]) -> dict[int, int]:
    """Compute unread counts for all given conversations in a single GROUP BY query."""
    if not conversation_ids:
        return {}

    now = utc_now()
    hidden_msg_ids = select(MessageDeletion.message_id).where(
        MessageDeletion.user_id == user_id
    )
    stmt = (
        select(Message.conversation_id, func.count(Message.id))
        .join(
            ConversationMember,
            (ConversationMember.conversation_id == Message.conversation_id)
            & (ConversationMember.user_id == user_id),
        )
        .where(
            Message.conversation_id.in_(conversation_ids),
            ConversationMember.left_at.is_(None),
            Message.sender_id.is_not(None),
            Message.sender_id != user_id,
            Message.is_deleted.is_(False),
            ~Message.id.in_(hidden_msg_ids),
            or_(Message.expires_at.is_(None), Message.expires_at > now),
            Message.id > func.coalesce(ConversationMember.last_read_message_id, 0),
        )
        .group_by(Message.conversation_id)
    )
    return {cid: int(cnt) for cid, cnt in db.execute(stmt).all()}


def _fetch_hidden_message_ids(
    db: Session, user_id: int, candidate_ids: list[int]
) -> set[int]:
    """Fetch which of candidate_ids were deleted-for-me by user_id in one query."""
    if not candidate_ids:
        return set()
    stmt = select(MessageDeletion.message_id).where(
        MessageDeletion.user_id == user_id,
        MessageDeletion.message_id.in_(candidate_ids),
    )
    return set(db.scalars(stmt).all())


def _find_latest_visible_message(
    db: Session, conversation_id: int, user_id: int
) -> Message | None:
    """Fallback when the conversation's last_message was deleted-for-me or expired."""
    now = utc_now()
    hidden_msg_ids = select(MessageDeletion.message_id).where(
        MessageDeletion.user_id == user_id
    )
    stmt = (
        select(Message)
        .options(
            joinedload(Message.sender),
            selectinload(Message.receipts),
            selectinload(Message.reactions),
            joinedload(Message.reply_to).joinedload(Message.sender),
        )
        .where(
            Message.conversation_id == conversation_id,
            ~Message.id.in_(hidden_msg_ids),
            or_(Message.expires_at.is_(None), Message.expires_at > now),
        )
        .order_by(Message.id.desc())
        .limit(1)
    )
    return db.scalar(stmt)


def compute_unread_count(db: Session, conversation_id: int, membership: ConversationMember) -> int:
    """Count active non-system messages sent by others after last_read_message_id."""
    return _batch_unread_counts(db, membership.user_id, [conversation_id]).get(
        conversation_id, 0
    )


def _load_conversation_full(db: Session, conversation_id: int) -> Conversation:
    stmt = (
        select(Conversation)
        .options(
            selectinload(Conversation.members).joinedload(ConversationMember.user),
            joinedload(Conversation.last_message).joinedload(Message.sender),
            joinedload(Conversation.last_message).selectinload(Message.receipts),
            joinedload(Conversation.last_message).selectinload(Message.reactions),
            joinedload(Conversation.last_message)
            .joinedload(Message.reply_to)
            .joinedload(Message.sender),
            joinedload(Conversation.pinned_message).joinedload(Message.sender),
            joinedload(Conversation.pinned_message).selectinload(Message.receipts),
            joinedload(Conversation.pinned_message).selectinload(Message.reactions),
            joinedload(Conversation.pinned_message)
            .joinedload(Message.reply_to)
            .joinedload(Message.sender),
        )
        .where(Conversation.id == conversation_id)
    )
    return db.scalar(stmt)


def build_conversation_out(
    db: Session,
    conversation: Conversation,
    current_user_id: int,
    my_membership: ConversationMember,
    precomputed_unread: int | None = None,
    precomputed_hidden_ids: set[int] | None = None,
) -> ConversationOut:
    """Assemble ConversationOut with unread count, last message, and direct chat peer info."""
    active_members = [m for m in conversation.members if m.left_at is None]
    active_members.sort(key=lambda m: (m.joined_at, m.id))

    other_user = None
    if conversation.type == "direct":
        for member in active_members:
            if member.user_id != current_user_id:
                other_user = UserBriefOut.model_validate(member.user)
                break

    if precomputed_hidden_ids is None:
        candidates = [
            mid
            for mid in (
                conversation.last_message.id if conversation.last_message else None,
                conversation.pinned_message.id if conversation.pinned_message else None,
            )
            if mid is not None
        ]
        hidden_ids = _fetch_hidden_message_ids(db, current_user_id, candidates)
    else:
        hidden_ids = precomputed_hidden_ids

    last_msg = conversation.last_message
    if last_msg is not None and (
        last_msg.id in hidden_ids or _is_message_expired(last_msg)
    ):
        last_msg = _find_latest_visible_message(db, conversation.id, current_user_id)

    last_message_out = serialize_message(last_msg) if last_msg is not None else None

    pinned_msg = conversation.pinned_message
    pinned_message_out = (
        serialize_message(pinned_msg)
        if pinned_msg is not None
        and pinned_msg.id not in hidden_ids
        and not pinned_msg.is_deleted
        and not _is_message_expired(pinned_msg)
        else None
    )

    unread = (
        precomputed_unread
        if precomputed_unread is not None
        else compute_unread_count(db, conversation.id, my_membership)
    )

    members_out = [
        ConversationMemberOut(
            id=m.id,
            user_id=m.user_id,
            role=m.role,
            last_read_message_id=m.last_read_message_id,
            joined_at=m.joined_at,
            left_at=m.left_at,
            user=UserBriefOut.model_validate(m.user),
        )
        for m in active_members
    ]

    return ConversationOut(
        id=conversation.id,
        type=conversation.type,
        direct_key=conversation.direct_key,
        name=conversation.name,
        avatar_url=conversation.avatar_url,
        disappearing_seconds=conversation.disappearing_seconds,
        created_by=conversation.created_by,
        last_message_id=last_msg.id if last_msg is not None else None,
        pinned_message_id=conversation.pinned_message_id if pinned_message_out else None,
        last_activity_at=conversation.last_activity_at,
        created_at=conversation.created_at,
        unread_count=unread,
        last_message=last_message_out,
        pinned_message=pinned_message_out,
        other_user=other_user,
        members=members_out,
    )


def list_conversations(db: Session, current_user: User) -> list[ConversationOut]:
    """Return all active conversations for the user, sorted by most recent activity."""
    stmt = (
        select(Conversation, ConversationMember)
        .join(
            ConversationMember,
            ConversationMember.conversation_id == Conversation.id,
        )
        .options(
            selectinload(Conversation.members).joinedload(ConversationMember.user),
            joinedload(Conversation.last_message).joinedload(Message.sender),
            joinedload(Conversation.last_message).selectinload(Message.receipts),
            joinedload(Conversation.last_message).selectinload(Message.reactions),
            joinedload(Conversation.last_message)
            .joinedload(Message.reply_to)
            .joinedload(Message.sender),
            joinedload(Conversation.pinned_message).joinedload(Message.sender),
            joinedload(Conversation.pinned_message).selectinload(Message.receipts),
            joinedload(Conversation.pinned_message).selectinload(Message.reactions),
            joinedload(Conversation.pinned_message)
            .joinedload(Message.reply_to)
            .joinedload(Message.sender),
        )
        .where(
            ConversationMember.user_id == current_user.id,
            ConversationMember.left_at.is_(None),
        )
        .order_by(Conversation.last_activity_at.desc(), Conversation.id.desc())
    )

    rows = db.execute(stmt).unique().all()
    conv_ids = [conv.id for conv, _m in rows]
    unread_map = _batch_unread_counts(db, current_user.id, conv_ids)

    candidate_msg_ids = [
        mid
        for conv, _m in rows
        for mid in (conv.last_message_id, conv.pinned_message_id)
        if mid is not None
    ]
    hidden_ids = _fetch_hidden_message_ids(db, current_user.id, candidate_msg_ids)

    return [
        build_conversation_out(
            db,
            conv,
            current_user.id,
            membership,
            precomputed_unread=unread_map.get(conv.id, 0),
            precomputed_hidden_ids=hidden_ids,
        )
        for conv, membership in rows
    ]


def get_or_create_direct_conversation(
    db: Session,
    current_user: User,
    target_user_id: int,
) -> ConversationOut:
    """Get an existing 1:1 conversation or create a new one using direct_key."""
    if target_user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot create a direct conversation with yourself",
        )

    target_user = db.get(User, target_user_id)
    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Target user not found",
        )

    smaller_id = min(current_user.id, target_user_id)
    larger_id = max(current_user.id, target_user_id)
    direct_key = f"{smaller_id}:{larger_id}"

    conversation = db.scalar(select(Conversation).where(Conversation.direct_key == direct_key))

    if conversation is None:
        conversation = Conversation(
            type="direct",
            direct_key=direct_key,
            created_by=current_user.id,
        )
        db.add(conversation)
        db.flush()

        db.add_all(
            [
                ConversationMember(
                    conversation_id=conversation.id,
                    user_id=current_user.id,
                    role="member",
                ),
                ConversationMember(
                    conversation_id=conversation.id,
                    user_id=target_user_id,
                    role="member",
                ),
            ]
        )
        db.commit()

    full_conv = _load_conversation_full(db, conversation.id)
    my_membership = next(
        m for m in full_conv.members if m.user_id == current_user.id and m.left_at is None
    )
    return build_conversation_out(db, full_conv, current_user.id, my_membership)


def get_conversation_detail(
    db: Session,
    current_user: User,
    conversation_id: int,
) -> ConversationOut:
    """Return full details for a single conversation the user belongs to."""
    _conv, my_membership = require_active_member(db, conversation_id, current_user.id)
    full_conv = _load_conversation_full(db, conversation_id)
    return build_conversation_out(db, full_conv, current_user.id, my_membership)


def get_conversation_messages(
    db: Session,
    current_user: User,
    conversation_id: int,
    before_id: int | None,
    limit: int,
) -> MessagePageOut:
    """Return non-expired messages in chronological order, paginating with before_id."""
    require_active_member(db, conversation_id, current_user.id)
    now = utc_now()

    hidden_msg_ids = select(MessageDeletion.message_id).where(
        MessageDeletion.user_id == current_user.id
    )
    stmt = (
        select(Message)
        .options(
            joinedload(Message.sender),
            selectinload(Message.receipts),
            selectinload(Message.reactions),
            joinedload(Message.reply_to).joinedload(Message.sender),
        )
        .where(
            Message.conversation_id == conversation_id,
            ~Message.id.in_(hidden_msg_ids),
            or_(Message.expires_at.is_(None), Message.expires_at > now),
        )
    )
    if before_id is not None:
        stmt = stmt.where(Message.id < before_id)

    # Fetch limit + 1 newest rows so we know whether older history exists
    stmt = stmt.order_by(Message.id.desc()).limit(limit + 1)
    rows = list(db.scalars(stmt).unique().all())

    has_more = len(rows) > limit
    page_rows = rows[:limit]
    # Reverse back to oldest -> newest for natural chat thread rendering
    page_rows.reverse()

    return MessagePageOut(
        items=[serialize_message(msg) for msg in page_rows],
        has_more=has_more,
    )
