from datetime import datetime

from sqlalchemy import ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base, UTCDateTime
from app.core.security import utc_now


class Conversation(Base):
    """Represents either a 1:1 direct chat or a multi-user group chat."""

    __tablename__ = "conversations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    type: Mapped[str] = mapped_column(String(16), nullable=False)  # 'direct' or 'group'
    # For direct chats, stored as "smallerId:largerId" so only one 1:1 chat can exist per pair
    direct_key: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    disappearing_seconds: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_by: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), nullable=False)
    # use_alter=True breaks the circular dependency between conversations and messages during table creation
    last_message_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("messages.id", use_alter=True, name="fk_conversations_last_message_id", ondelete="SET NULL"),
        nullable=True,
    )
    pinned_message_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("messages.id", use_alter=True, name="fk_conversations_pinned_message_id", ondelete="SET NULL"),
        nullable=True,
    )
    last_activity_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)

    creator = relationship("User", foreign_keys=[created_by])
    members = relationship(
        "ConversationMember",
        back_populates="conversation",
        cascade="all, delete-orphan",
    )
    messages = relationship(
        "Message",
        foreign_keys="Message.conversation_id",
        back_populates="conversation",
        cascade="all, delete-orphan",
    )
    last_message = relationship("Message", foreign_keys=[last_message_id], post_update=True)
    pinned_message = relationship("Message", foreign_keys=[pinned_message_id], post_update=True)


class ConversationMember(Base):
    """Links users to conversations and tracks their role and read cursor."""

    __tablename__ = "conversation_members"
    __table_args__ = (
        UniqueConstraint("conversation_id", "user_id", name="uq_conversation_members_conv_user"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    conversation_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("conversations.id", ondelete="CASCADE"),
        nullable=False,
    )
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False, default="member")  # 'admin' or 'member'
    # Highest message id this member has read; unread count is derived from messages after this id
    last_read_message_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("messages.id", use_alter=True, name="fk_members_last_read_message_id", ondelete="SET NULL"),
        nullable=True,
    )
    joined_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)
    left_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)

    conversation = relationship("Conversation", back_populates="members")
    user = relationship("User", back_populates="memberships")
    last_read_message = relationship("Message", foreign_keys=[last_read_message_id])
