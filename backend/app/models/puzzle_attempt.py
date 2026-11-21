import enum
import uuid
from datetime import UTC, datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class AttemptStatus(enum.StrEnum):
    INCORRECT = "incorrect"
    IN_PROGRESS = "in_progress"
    CORRECT = "correct"
    GAVE_UP = "gave_up"


class PuzzleAttempt(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "puzzle_attempts"
    __table_args__ = (
        Index("ix_puzzle_attempts_user_id_attempted_at", "user_id", "attempted_at"),
        Index("ix_puzzle_attempts_puzzle_id", "puzzle_id"),
    )

    puzzle_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("puzzles.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    submitted_moves: Mapped[list[str]] = mapped_column(
        ARRAY(String(20)), nullable=False, default=list
    )
    is_correct: Mapped[bool] = mapped_column(nullable=False, default=False)
    hints_used: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    duration_ms: Mapped[int | None] = mapped_column(Integer, nullable=True)
    status: Mapped[AttemptStatus] = mapped_column(
        SQLEnum(AttemptStatus), nullable=False, default=AttemptStatus.INCORRECT
    )
    engine_reply: Mapped[str | None] = mapped_column(String(20), nullable=True)
    solution_json: Mapped[dict | None] = mapped_column(JSONB, nullable=True)
    attempted_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=lambda: datetime.now(UTC), nullable=False
    )

    puzzle = relationship("Puzzle", back_populates="attempts")
    user = relationship("User", back_populates="puzzle_attempts")

    def __repr__(self) -> str:
        return (
            f"<PuzzleAttempt(id={self.id}, puzzle_id={self.puzzle_id}, "
            f"user_id={self.user_id}, status={self.status})>"
        )
