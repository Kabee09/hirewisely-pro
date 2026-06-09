from pydantic_settings import BaseSettings
from typing import Literal


class Settings(BaseSettings):
    # App
    APP_ENV: Literal["development", "staging", "production"] = "development"
    SECRET_KEY: str = "dev_secret_change_in_prod"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 30

    # Database
    DATABASE_URL: str = "postgresql+asyncpg://hirewisely:hirewisely_dev@localhost:5432/hirewisely"

    # Redis / Celery
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/1"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/2"

    # AI providers
    OPENAI_API_KEY: str = ""
    GEMINI_API_KEY: str = ""
    WHISPER_MODEL: str = "base"
    BERT_MODEL: str = "sentence-transformers/all-MiniLM-L6-v2"

    # Storage
    STORAGE_BACKEND: Literal["local", "s3"] = "local"
    LOCAL_MEDIA_PATH: str = "./media"
    AWS_ACCESS_KEY_ID: str = ""
    AWS_SECRET_ACCESS_KEY: str = ""
    AWS_S3_BUCKET: str = "hirewisely-media"
    AWS_REGION: str = "us-east-1"

    # CORS
    FRONTEND_URL: str = "http://localhost:3000"

    # Email
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASSWORD: str = ""

    class Config:
        env_file = ".env"
        case_sensitive = True


settings = Settings()
