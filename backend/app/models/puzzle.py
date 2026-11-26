import enum
import uuid

from sqlalchemy import Enum as SQLEnum
from sqlalchemy import ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class SideToMove(enum.StrEnum):
    WHITE = "white"
    BLACK = "black"


class Difficulty(enum.StrEnum):
    EASY = "easy"
    MEDIUM = "medium"
    HARD = "hard"


class VerificationStatus(enum.StrEnum):
    PENDING = "pending"
    VERIFIED = "verified"
    REJECTED_AMBIGUOUS = "rejected_ambiguous"
    REJECTED_UNSTABLE = "rejected_unstable"
    REJECTED_NOT_WINNING = "rejected_not_winning"
    REJECTED_ILLEGAL_SOLUTION = "rejected_illegal_solution"


class Puzzle(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "puzzles"
    __table_args__ = (
        Index("ix_puzzles_theme_difficulty", "theme", "difficulty"),
        Index("ix_puzzles_owner_user_id", "owner_user_id"),
        Index("ix_puzzles_source_game_id", "source_game_id"),
    )

    source_game_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("games.id", ondelete="SET NULL"), nullable=True
    )
    source_position_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("position_analyses.id", ondelete="SET NULL"), nullable=True
    )
    owner_user_id: Mapped[uuid.UUID | None] = mapped_column(
        # User-derived data: deleting the account must delete the puzzles,
        # never leave them ownerless (privacy). SET NULL here would orphan
        # them as effectively public rows.
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True
    )
    fen: Mapped[str] = mapped_column(String(255), nullable=False)
    side_to_move: Mapped[SideToMove] = mapped_column(SQLEnum(SideToMove), nullable=False)
    theme: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    difficulty: Mapped[Difficulty] = mapped_column(SQLEnum(Difficulty), nullable=False)
    solution_json: Mapped[dict] = mapped_column(JSONB, nullable=False)
    verification_status: Mapped[VerificationStatus] = mapped_column(
        SQLEnum(VerificationStatus), nullable=False, default=VerificationStatus.PENDING
    )
    verification_reason: Mapped[str | None] = mapped_column(String(32), nullable=True)
    verification_depth: Mapped[int | None] = mapped_column(Integer, nullable=True)
    engine_version: Mapped[str | None] = mapped_column(String(100), nullable=True)

    source_game = relationship("Game", back_populates="puzzles")
    attempts = relationship("PuzzleAttempt", back_populates="puzzle", lazy="dynamic")
    recommendations = relationship("Recommendation", back_populates="puzzle", lazy="dynamic")

    def __repr__(self) -> str:
        return (
            f"<Puzzle(id={self.id}, theme={self.theme}, "
            f"difficulty={self.difficulty}, status={self.verification_status})>"
        )
