from pathlib import Path
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse

from app.core.deps import get_current_user
from app.models.user import User

router = APIRouter(prefix="/uploads", tags=["uploads"])

UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

# Whitelist safe file extensions; explicitly excludes HTML/SVG/JS to prevent Stored XSS
ALLOWED_IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp"}
ALLOWED_FILE_EXTENSIONS = ALLOWED_IMAGE_EXTENSIONS | {
    ".pdf",
    ".txt",
    ".csv",
    ".json",
    ".zip",
    ".doc",
    ".docx",
    ".mp3",
    ".mp4",
    ".wav",
}


@router.post("")
async def upload_attachment(
    file: UploadFile = File(...),
    _current_user: User = Depends(get_current_user),
):
    """Save an allowed image or document attachment and return its URL."""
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
    suffix = Path(original_name).suffix.lower()[:16]
    if suffix not in ALLOWED_FILE_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file type '{suffix or 'unknown'}'",
        )

    stored_name = f"{uuid4().hex}{suffix}"
    target_path = UPLOAD_DIR / stored_name
    target_path.write_bytes(raw_bytes)

    return {
        "attachment_url": f"/uploads/{stored_name}",
        "attachment_name": original_name,
        "attachment_type": file.content_type or "application/octet-stream",
    }


@router.get("/{filename}")
def get_uploaded_attachment(filename: str):
    """Serve uploaded files safely with nosniff and download disposition for non-images."""
    safe_name = Path(filename).name
    if safe_name != filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid filename")

    file_path = UPLOAD_DIR / safe_name
    if not file_path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attachment not found")

    suffix = file_path.suffix.lower()
    headers = {"X-Content-Type-Options": "nosniff"}
    if suffix not in ALLOWED_IMAGE_EXTENSIONS:
        headers["Content-Disposition"] = f'attachment; filename="{safe_name}"'

    return FileResponse(path=file_path, headers=headers)
