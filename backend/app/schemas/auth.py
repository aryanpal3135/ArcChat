from pydantic import BaseModel, Field, model_validator

from app.schemas.user import UserOut


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned if cleaned else None


class RequestOtpIn(BaseModel):
    """Request body for POST /auth/request-otp."""

    phone_number: str | None = None
    username: str | None = None

    @model_validator(mode="after")
    def require_phone_or_username(self):
        self.phone_number = _clean_optional_text(self.phone_number)
        self.username = _clean_optional_text(self.username)
        if self.username:
            self.username = self.username.lower()
        if not self.phone_number and not self.username:
            raise ValueError("Provide either phone_number or username.")
        return self


class RequestOtpOut(BaseModel):
    """Response body for POST /auth/request-otp."""

    message: str


class VerifyOtpIn(BaseModel):
    """Request body for POST /auth/verify-otp."""

    phone_number: str | None = None
    username: str | None = None
    otp: str = Field(min_length=1, max_length=12)

    @model_validator(mode="after")
    def require_phone_or_username(self):
        self.phone_number = _clean_optional_text(self.phone_number)
        self.username = _clean_optional_text(self.username)
        if self.username:
            self.username = self.username.lower()
        self.otp = self.otp.strip()
        if not self.phone_number and not self.username:
            raise ValueError("Provide either phone_number or username.")
        return self


class AuthOut(BaseModel):
    """Response body for POST /auth/verify-otp."""

    access_token: str
    token_type: str = "bearer"
    is_new_user: bool
    user: UserOut
