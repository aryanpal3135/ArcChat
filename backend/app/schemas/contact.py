from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.user import UserOut


class ContactCreate(BaseModel):
    """Create a contact using either user ID, phone number, or username."""

    contact_user_id: int | None = None
    phone_number: str | None = None
    username: str | None = None
    nickname: str | None = Field(default=None, max_length=100)

    @model_validator(mode="after")
    def require_target(self):
        if self.phone_number is not None:
            self.phone_number = self.phone_number.strip() or None
        if self.username is not None:
            self.username = self.username.strip().lower() or None
        if self.nickname is not None:
            self.nickname = self.nickname.strip() or None

        if not self.contact_user_id and not self.phone_number and not self.username:
            raise ValueError("Provide contact_user_id, phone_number, or username.")
        return self


class ContactOut(BaseModel):
    """Saved contact entry returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    contact_user_id: int
    nickname: str | None = None
    created_at: datetime
    contact_user: UserOut
