from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

# Repository-default secret. Startup refuses to serve with this value when
# DEBUG is false (see main.lifespan) so a production deploy can never sign
# session cookies with a secret published in the repository.
DEFAULT_SECRET_KEY = "dev-secret-change-in-production-32-chars-min"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    APP_NAME: str = "ChessMind AI"
    APP_VERSION: str = "0.1.0"
    DEBUG: bool = False
    API_PREFIX: str = "/api/v1"
    DEV_CREATE_SCHEMA_ON_STARTUP: bool = False

    # Database
    DATABASE_URL: str = Field(
        default="postgresql+asyncpg://chessmind:chessmind@localhost:5432/chessmind",
        description="PostgreSQL async connection URL",
    )
    DATABASE_POOL_SIZE: int = 10
    DATABASE_MAX_OVERFLOW: int = 20

    # Auth
    SECRET_KEY: str = Field(default=DEFAULT_SECRET_KEY, min_length=32)
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30 * 24 * 60  # 30 days
    COOKIE_NAME: str = "chessmind_session"
    COOKIE_DOMAIN: str | None = None
    COOKIE_SECURE: bool = False
    COOKIE_SAMESITE: str = "lax"

    # CORS
    CORS_ORIGINS: list[str] = Field(default=["http://localhost:3000", "http://127.0.0.1:3000"])

    # Stockfish
    STOCKFISH_PATH: str = "/usr/local/bin/stockfish"
    STOCKFISH_THREADS: int = 1
    STOCKFISH_HASH: int = 64
    DEFAULT_ANALYSIS_DEPTH: int = 16
    ANALYSIS_TIMEOUT_SECONDS: int = 10

    # Job Queue
    JOB_POLL_INTERVAL_SECONDS: float = 0.5
    JOB_MAX_RETRIES: int = 3

    # LLM
    LLM_PROVIDER: str = "fake"
    LLM_API_KEY: str | None = None
    LLM_MODEL: str = "gpt-4"
    LLM_TIMEOUT_SECONDS: int = 30

    # Historical sources
    HISTORICAL_PGN_DIR: str = "/app/data/historical"

    # Integrations (User-Agent contact + optional Lichess OAuth token)
    CONTACT_EMAIL: str = "support@chessmind.local"
    LICHESS_TOKEN: str | None = None

    # Logging
    LOG_LEVEL: str = "INFO"
    LOG_JSON: bool = True


@lru_cache
def get_settings() -> Settings:
    return Settings()
