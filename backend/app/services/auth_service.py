from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import create_access_token
from app.models.user import User
from app.schemas.auth import AuthOut, RequestOtpIn, RequestOtpOut, VerifyOtpIn
from app.schemas.user import UserOut, UserUpdate

# Palette keys for user avatars; exact hex colors are styled on the frontend
AVATAR_COLORS = ["blue", "teal", "green", "indigo", "purple", "orange", "pink"]


def request_otp(payload: RequestOtpIn) -> RequestOtpOut:
    """Mock OTP request; in production this would trigger an SMS or email provider."""
    target = payload.phone_number or f"@{payload.username}"
    return RequestOtpOut(message=f"OTP sent to {target}. Use {settings.mock_otp} to verify.")


def verify_otp(db: Session, payload: VerifyOtpIn) -> AuthOut:
    """Verify the mock OTP, create the user if new, and return a signed JWT."""
    if payload.otp != settings.mock_otp:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid OTP code",
        )

    # Look up existing user by phone_number first, or fall back to username
    if payload.phone_number:
        stmt = select(User).where(User.phone_number == payload.phone_number)
    else:
        stmt = select(User).where(User.username == payload.username)

    user = db.scalar(stmt)
    is_new_user = False

    if user is None:
        is_new_user = True
        existing_count = db.query(User).count()
        color = AVATAR_COLORS[existing_count % len(AVATAR_COLORS)]
        user = User(
            phone_number=payload.phone_number,
            username=payload.username,
            display_name="",
            avatar_color=color,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    token = create_access_token(user.id)
    return AuthOut(
        access_token=token,
        is_new_user=is_new_user,
        user=UserOut.model_validate(user),
    )


def update_profile(db: Session, current_user: User, payload: UserUpdate) -> User:
    """Update the authenticated user's profile fields with uniqueness checks."""
    updates = payload.model_dump(exclude_unset=True)

    if "display_name" in updates and updates["display_name"] is not None:
        cleaned_name = updates["display_name"].strip()
        if not cleaned_name:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Display name cannot be blank",
            )
        current_user.display_name = cleaned_name

    if "username" in updates:
        if updates["username"] is None:
            current_user.username = None
        else:
            cleaned_username = updates["username"].strip().lower()
            if len(cleaned_username) < 3:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Username must be at least 3 characters",
                )
            taken = db.scalar(
                select(User).where(User.username == cleaned_username, User.id != current_user.id)
            )
            if taken is not None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Username is already taken",
                )
            current_user.username = cleaned_username

    if "about" in updates and updates["about"] is not None:
        current_user.about = updates["about"].strip()

    if "avatar_url" in updates:
        current_user.avatar_url = updates["avatar_url"]

    if "avatar_color" in updates and updates["avatar_color"] is not None:
        current_user.avatar_color = updates["avatar_color"].strip()

    db.commit()
    db.refresh(current_user)
    return current_user
