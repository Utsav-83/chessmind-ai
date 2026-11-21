import enum
import uuid
from datetime import date

from sqlalchemy import Date, ForeignKey, Index, Integer, String, Text
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class SourceType(enum.StrEnum):
    UPLOAD = "upload"
    HISTORICAL = "historical"


class UserColor(enum.StrEnum):
    WHITE = "white"
    BLACK = "black"
    UNKNOWN = "unknown"


class Game(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "games"
    __table_args__ = (
        Index("ix_games_user_id_created_at", "user_id", "created_at"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source_type: Mapped[SourceType] = mapped_column(SQLEnum(SourceType), nullable=False)
    source_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    source_url: Mapped[str | None] = mapped_column(Text, nullable=True)
    players: Mapped[dict] = mapped_column(JSONB, nullable=False)
    event: Mapped[str | None] = mapped_column(String(255), nullable=True)
    played_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    round: Mapped[str | None] = mapped_column(String(50), nullable=True)
    result: Mapped[str | None] = mapped_column(String(20), nullable=True)
    user_color: Mapped[UserColor | None] = mapped_column(SQLEnum(UserColor), nullable=True)
    pgn_text: Mapped[str] = mapped_column(Text, nullable=False)

    user = relationship("User", back_populates="games")
    analysis_jobs = relationship("AnalysisJob", back_populates="game", lazy="dynamic")
    position_analyses = relationship("PositionAnalysis", back_populates="game", lazy="dynamic")
    explanations = relationship("Explanation", back_populates="game", lazy="dynamic")
    puzzles = relationship("Puzzle", back_populates="source_game", lazy="dynamic")
    moves = relationship(
        "GameMove", back_populates="game", lazy="selectin", order_by="GameMove.ply"
    )

    def __repr__(self) -> str:
        return (
            f"<Game(id={self.id}, "
            f"white={self.players.get('white')}, "
            f"black={self.players.get('black')})>"
        )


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
