import enum
import uuid

from sqlalchemy import Enum as SQLEnum
from sqlalchemy import ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class RecommendationStatus(enum.StrEnum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    DISMISSED = "dismissed"


class Recommendation(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "recommendations"
    __table_args__ = (
        Index("ix_recommendations_user_id_status", "user_id", "status"),
        Index("ix_recommendations_puzzle_id", "puzzle_id"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    puzzle_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("puzzles.id", ondelete="SET NULL"), nullable=True
    )
    player_profile_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("player_profiles.id", ondelete="SET NULL"), nullable=True
    )
    theme: Mapped[str] = mapped_column(String(50), nullable=False)
    reason: Mapped[str] = mapped_column(String(500), nullable=False)
    priority: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[RecommendationStatus] = mapped_column(
        SQLEnum(RecommendationStatus), nullable=False, default=RecommendationStatus.PENDING
    )

    user = relationship("User", back_populates="recommendations")
    puzzle = relationship("Puzzle", back_populates="recommendations")
    player_profile = relationship("PlayerProfile", back_populates="recommendations")

    def __repr__(self) -> str:
        return (
            f"<Recommendation(id={self.id}, user_id={self.user_id}, "
            f"theme={self.theme}, priority={self.priority})>"
        )
