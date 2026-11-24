"""GameMove model for per-ply move storage."""
import uuid

from sqlalchemy import ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, UUIDMixin


class GameMove(Base, UUIDMixin):
    __tablename__ = "game_moves"
    __table_args__ = (
        Index("ix_game_moves_game_id_ply", "game_id", "ply"),
    )

    game_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), nullable=False, index=True
    )
    ply: Mapped[int] = mapped_column(Integer, nullable=False)
    san: Mapped[str] = mapped_column(String(20), nullable=False)
    uci: Mapped[str] = mapped_column(String(20), nullable=False)
    fen_before: Mapped[str] = mapped_column(String(255), nullable=False)
    fen_after: Mapped[str] = mapped_column(String(255), nullable=False)

    game = relationship("Game", back_populates="moves")

    def __repr__(self) -> str:
        return f"<GameMove(game_id={self.game_id}, ply={self.ply}, san={self.san})>"
