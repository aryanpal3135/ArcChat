from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.schemas.auth import AuthOut, RequestOtpIn, RequestOtpOut, VerifyOtpIn
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/request-otp", response_model=RequestOtpOut)
def request_otp(payload: RequestOtpIn):
    """Send a mock OTP to the provided phone number or username."""
    return auth_service.request_otp(payload)


@router.post("/verify-otp", response_model=AuthOut)
def verify_otp(payload: VerifyOtpIn, db: Session = Depends(get_db)):
    """Verify the mock OTP and return a JWT plus user info."""
    return auth_service.verify_otp(db, payload)
