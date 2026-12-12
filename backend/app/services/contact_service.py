from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.contact import Contact
from app.models.user import User
from app.schemas.contact import ContactCreate


def search_users(db: Session, current_user: User, query: str) -> list[User]:
    """Search registered users by display name, username, or phone (excluding yourself)."""
    cleaned = query.strip()
    if not cleaned:
        return []

    pattern = f"%{cleaned}%"
    stmt = (
        select(User)
        .where(
            User.id != current_user.id,
            or_(
                User.display_name.ilike(pattern),
                User.username.ilike(pattern),
                User.phone_number.ilike(pattern),
            ),
        )
        .order_by(User.display_name.asc(), User.id.asc())
        .limit(20)
    )
    return list(db.scalars(stmt).all())


def list_contacts(db: Session, current_user: User) -> list[Contact]:
    """Return all contacts saved by the current user, with user profiles loaded."""
    stmt = (
        select(Contact)
        .options(joinedload(Contact.contact_user))
        .where(Contact.owner_id == current_user.id)
        .order_by(Contact.id.asc())
    )
    return list(db.scalars(stmt).all())


def _find_target_user(db: Session, payload: ContactCreate) -> User:
    if payload.contact_user_id is not None:
        user = db.get(User, payload.contact_user_id)
    elif payload.phone_number is not None:
        user = db.scalar(select(User).where(User.phone_number == payload.phone_number))
    else:
        user = db.scalar(select(User).where(User.username == payload.username))

    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found",
        )
    return user


def add_contact(db: Session, current_user: User, payload: ContactCreate) -> Contact:
    """Save another user as a contact for the current user."""
    target = _find_target_user(db, payload)

    if target.id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot add yourself as a contact",
        )

    existing = db.scalar(
        select(Contact).where(
            Contact.owner_id == current_user.id,
            Contact.contact_user_id == target.id,
        )
    )
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Contact already exists",
        )

    contact = Contact(
        owner_id=current_user.id,
        contact_user_id=target.id,
        nickname=payload.nickname,
    )
    db.add(contact)
    db.commit()
    db.refresh(contact)

    # Load relationship cleanly for the response schema
    return db.scalar(
        select(Contact).options(joinedload(Contact.contact_user)).where(Contact.id == contact.id)
    )


def delete_contact(db: Session, current_user: User, contact_id: int) -> None:
    """Delete one of the current user's saved contacts."""
    contact = db.scalar(
        select(Contact).where(
            Contact.id == contact_id,
            Contact.owner_id == current_user.id,
        )
    )
    if contact is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Contact not found",
        )

    db.delete(contact)
    db.commit()
