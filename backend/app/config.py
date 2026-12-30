import os
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


_BACKEND_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
_ENV_FILE = os.path.join(_BACKEND_DIR, ".env")


class Settings(BaseSettings):
    APP_NAME: str = "Shivamogga Smart Auto - Prepaid Auto & Traffic Police System"
    VERSION: str = "1.0.0"
    DATABASE_URL: str = "sqlite:///./shivamogga_auto.db"
    SECRET_KEY: str = "smg-traffic-police-jwt-secret-change-in-prod-2026"
    QR_HMAC_SECRET: str = "smg-qr-hmac-sha256-secret-change-in-prod-2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 12  # 12 hours
    BASE_URL: str = "http://localhost:5173"
    FRONTEND_URL: str = "http://localhost:5173"
    CORS_ORIGINS: str = "http://localhost:5173,http://127.0.0.1:5173"
    UPLOAD_DIR: str = os.path.join(_BACKEND_DIR, "uploads")
    GROQ_API_KEY: str = ""
    GROQ_MODEL: str = "llama-3.3-70b-versatile"
    RAZORPAY_KEY_ID: str = "rzp_test_shivamogga_demo"
    RAZORPAY_KEY_SECRET: str = "smg_rzp_test_secret_2026"

    model_config = SettingsConfigDict(env_file=(_ENV_FILE, ".env"), env_file_encoding="utf-8", extra="ignore")


def get_settings() -> Settings:
    settings = Settings()
    os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
    return settings
