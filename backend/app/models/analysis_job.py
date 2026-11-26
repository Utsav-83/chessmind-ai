import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Index, String, Text
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class JobStatus(enum.StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


class JobType(enum.StrEnum):
    ANALYSIS = "analysis"
    EXPLAIN = "explain"
    PUZZLE_VERIFY = "puzzle_verify"
    INTEGRATION_SYNC = "integration_sync"


class AnalysisJob(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "analysis_jobs"
    __table_args__ = (
        Index("ix_analysis_jobs_status_created_at", "status", "created_at"),
        Index("ix_analysis_jobs_game_id", "game_id"),
        Index("ix_analysis_jobs_user_id", "user_id"),
        Index("ix_analysis_jobs_heartbeat_at", "heartbeat_at"),
    )

    game_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), nullable=True
    )
    integration_account_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("integration_accounts.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[JobStatus] = mapped_column(
        SQLEnum(JobStatus), nullable=False, default=JobStatus.QUEUED
    )
    progress: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    job_type: Mapped[JobType] = mapped_column(
        SQLEnum(JobType), nullable=False, default=JobType.ANALYSIS
    )
    settings_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    engine_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    engine_version: Mapped[str | None] = mapped_column(String(100), nullable=True)
    depth: Mapped[int | None] = mapped_column(nullable=True)
    time_limit_ms: Mapped[int | None] = mapped_column(nullable=True)
    multipv: Mapped[int | None] = mapped_column(nullable=True)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Worker heartbeat - updated periodically while job is running
    heartbeat_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    game = relationship("Game", back_populates="analysis_jobs")
    user = relationship("User", back_populates="analysis_jobs")

    def __repr__(self) -> str:
        return f"<AnalysisJob(id={self.id}, game_id={self.game_id}, status={self.status})>"
