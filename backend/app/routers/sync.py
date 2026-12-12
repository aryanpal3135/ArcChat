from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.models.user import User
from app.schemas.message import SyncOut
from app.services import message_service

router = APIRouter(tags=["sync"])


@router.get("/sync", response_model=SyncOut)
def sync_messages(
    after_message_id: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Fetch any messages created after after_message_id across the user's chats."""
    return message_service.sync_after_message(db, current_user.id, after_message_id)
