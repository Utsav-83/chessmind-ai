"""IntegrationAccount model for linked platform accounts."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, func
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class Platform(enum.StrEnum):
    CHESS_COM = "chess_com"
    LICHESS = "lichess"


class SyncStatus(enum.StrEnum):
    IDLE = "idle"
    SYNCING = "syncing"
    COMPLETED = "completed"
    FAILED = "failed"


class SyncErrorCode(enum.StrEnum):
    USER_NOT_FOUND = "user_not_found"
    RATE_LIMITED = "rate_limited"
    PLATFORM_UNAVAILABLE = "platform_unavailable"
    INVALID_RESPONSE = "invalid_response"
    INTERNAL = "internal"


class IntegrationAccount(Base, UUIDMixin, TimestampMixin):
    """Linked platform account for a user."""

    __tablename__ = "integration_accounts"
    __table_args__ = (
        Index("ix_integration_accounts_sync_status", "sync_status"),
        Index(
            "uq_integration_accounts_user_platform_username",
            "user_id",
            "platform",
            func.lower("username"),
            unique=True,
        ),
    )

    # index=True → ix_<table>_<column> = ix_integration_accounts_user_id
    # (same name as migration aece323e57a5; do not also declare it in __table_args__)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    platform: Mapped[Platform] = mapped_column(
        SQLEnum(Platform), nullable=False
    )
    username: Mapped[str] = mapped_column(String(30), nullable=False)
    platform_user_id: Mapped[str] = mapped_column(String(100), nullable=False)
    profile: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    ratings: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    sync_status: Mapped[SyncStatus] = mapped_column(
        SQLEnum(SyncStatus), nullable=False, default=SyncStatus.IDLE
    )
    sync_error_code: Mapped[SyncErrorCode | None] = mapped_column(
        SQLEnum(SyncErrorCode), nullable=True
    )
    imported_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_synced_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    ownership_verified: Mapped[bool] = mapped_column(default=False)

    user = relationship("User", back_populates="integration_accounts")
    games = relationship("IntegrationGame", back_populates="account", lazy="dynamic")

    def __repr__(self) -> str:
        return (
            f"<IntegrationAccount(id={self.id}, platform={self.platform}, "
            f"username={self.username})>"
        )
