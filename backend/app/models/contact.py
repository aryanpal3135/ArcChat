from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.core.security import utc_now


class Contact(Base):
    """Represents a saved contact entry owned by one user pointing to another user."""

    __tablename__ = "contacts"
    __table_args__ = (
        # A user cannot save the same contact user twice
        UniqueConstraint("owner_id", "contact_user_id", name="uq_contacts_owner_contact"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    owner_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    contact_user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    nickname: Mapped[str | None] = mapped_column(String(100), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)

    owner = relationship("User", foreign_keys=[owner_id], back_populates="owned_contacts")
    contact_user = relationship("User", foreign_keys=[contact_user_id])
