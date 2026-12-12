from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.core.deps import get_current_user
from app.models.user import User

router = APIRouter(prefix="/uploads", tags=["uploads"])

UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB


@router.post("")
async def upload_attachment(
    file: UploadFile = File(...),
    _current_user: User = Depends(get_current_user),
):
    """Save an uploaded image or file attachment and return its public URL."""
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    raw_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Attachment exceeds the 10 MB limit",
        )
    if len(raw_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty",
        )

    original_name = Path(file.filename or "attachment").name
    suffix = Path(original_name).suffix[:16]
    stored_name = f"{uuid4().hex}{suffix}"
    target_path = UPLOAD_DIR / stored_name
    target_path.write_bytes(raw_bytes)

    return {
        "attachment_url": f"/uploads/{stored_name}",
        "attachment_name": original_name,
        "attachment_type": file.content_type or "application/octet-stream",
    }
