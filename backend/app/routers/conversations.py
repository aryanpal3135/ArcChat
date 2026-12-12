from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.models.user import User
from app.schemas.conversation import ConversationOut, DirectConversationIn
from app.schemas.message import MessagePageOut
from app.services import conversation_service

router = APIRouter(prefix="/conversations", tags=["conversations"])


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
