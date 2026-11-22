import enum
import uuid

from sqlalchemy import Enum as SQLEnum
from sqlalchemy import Float, ForeignKey, Index, Integer, String
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UUIDMixin


class Label(enum.StrEnum):
    BEST = "best"
    GOOD = "good"
    INACCURACY = "inaccuracy"
    MISTAKE = "mistake"
    BLUNDER = "blunder"


class EvaluationPerspective(enum.StrEnum):
    WHITE = "white"


class Evaluation(Base):
    __tablename__ = "evaluations"
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    perspective: Mapped[EvaluationPerspective] = mapped_column(
        SQLEnum(EvaluationPerspective), nullable=False
    )
    cp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    mate_in: Mapped[int | None] = mapped_column(Integer, nullable=True)


class PositionAnalysis(Base, UUIDMixin):
    __tablename__ = "position_analyses"
    __table_args__ = (
        Index("ix_position_analyses_game_id_ply", "game_id", "ply"),
    )

    game_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ply: Mapped[int] = mapped_column(Integer, nullable=False)
    fen: Mapped[str] = mapped_column(String(255), nullable=False)
    played_move: Mapped[str | None] = mapped_column(String(20), nullable=True)
    eval_before_cp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    eval_before_mate: Mapped[int | None] = mapped_column(Integer, nullable=True)
    eval_after_cp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    eval_after_mate: Mapped[int | None] = mapped_column(Integer, nullable=True)
    eval_loss: Mapped[float | None] = mapped_column(Float, nullable=True)
    best_move: Mapped[str | None] = mapped_column(String(20), nullable=True)
    pv: Mapped[list[str]] = mapped_column(ARRAY(String(20)), nullable=False, default=list)
    depth: Mapped[int] = mapped_column(Integer, nullable=False)
    nodes: Mapped[int] = mapped_column(Integer, nullable=False)
    label: Mapped[Label] = mapped_column(SQLEnum(Label), nullable=False)
    is_critical: Mapped[bool] = mapped_column(nullable=False, default=False)

    game = relationship("Game", back_populates="position_analyses")
    explanations = relationship("Explanation", back_populates="position_analysis", lazy="dynamic")

    def __repr__(self) -> str:
        return (
            f"<PositionAnalysis(id={self.id}, "
            f"game_id={self.game_id}, ply={self.ply}, "
            f"label={self.label})>"
        )
