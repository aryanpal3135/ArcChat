from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env file."""

    database_url: str = "sqlite:///./signal.db"
    jwt_secret: str = "dev-secret-key-change-this-in-production-32b"
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = 60 * 24 * 7  # 7 days so dev sessions stay logged in
    mock_otp: str = "123456"
    frontend_origin: str = "http://localhost:3000,http://127.0.0.1:3000"

    # Load backend/.env if present; ignore extra env vars so deployment stays flexible
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @property
    def cors_origins(self) -> list[str]:
        """Support one or comma-separated frontend origins from FRONTEND_ORIGIN."""
        return [
            origin.strip().rstrip("/")
            for origin in self.frontend_origin.split(",")
            if origin.strip()
        ]


settings = Settings()
