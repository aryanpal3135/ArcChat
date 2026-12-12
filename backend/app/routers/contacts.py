from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.models.user import User
from app.schemas.contact import ContactCreate, ContactOut
from app.services import contact_service

router = APIRouter(prefix="/contacts", tags=["contacts"])


@router.get("", response_model=list[ContactOut])
def list_contacts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """List all contacts saved by the current user."""
    return contact_service.list_contacts(db, current_user)


@router.post("", response_model=ContactOut, status_code=status.HTTP_201_CREATED)
def add_contact(
    payload: ContactCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Add another registered user to the current user's contacts."""
    return contact_service.add_contact(db, current_user, payload)


@router.delete("/{contact_id}")
def delete_contact(
    contact_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Remove a saved contact by its contact ID."""
    contact_service.delete_contact(db, current_user, contact_id)
    return {"deleted": True, "id": contact_id}
