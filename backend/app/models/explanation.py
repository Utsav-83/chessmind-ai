import enum
import uuid

from sqlalchemy import Enum as SQLEnum
from sqlalchemy import ForeignKey, Index, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class ValidationStatus(enum.StrEnum):
    VALID = "valid"
    REGENERATED = "regenerated"
    FAILED = "failed"
    FALLBACK = "fallback"


class Explanation(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "explanations"
    __table_args__ = (
        Index("ix_explanations_position_analysis_id", "position_analysis_id"),
        Index("ix_explanations_game_id", "game_id"),
    )

    position_analysis_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("position_analyses.id", ondelete="CASCADE"), nullable=False
    )
    game_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), nullable=False
    )
    model_name: Mapped[str] = mapped_column(String(100), nullable=False)
    prompt_version: Mapped[str] = mapped_column(String(50), nullable=False)
    explanation_json: Mapped[dict] = mapped_column(JSONB, nullable=False)
    validation_status: Mapped[ValidationStatus] = mapped_column(
        SQLEnum(ValidationStatus), nullable=False, default=ValidationStatus.VALID
    )

    position_analysis = relationship("PositionAnalysis", back_populates="explanations")
    game = relationship("Game", back_populates="explanations")

    def __repr__(self) -> str:
        return (
            f"<Explanation(id={self.id}, "
            f"position_analysis_id={self.position_analysis_id}, "
            f"status={self.validation_status})>"
        )
