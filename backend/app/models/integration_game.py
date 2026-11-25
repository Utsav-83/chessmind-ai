"""IntegrationGame model for games imported from platform accounts."""

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy import Enum as SQLEnum
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class TimeClass(enum.StrEnum):
    BULLET = "bullet"
    BLITZ = "blitz"
    RAPID = "rapid"
    DAILY = "daily"
    CLASSICAL = "classical"


class Result(enum.StrEnum):
    WIN = "win"
    LOSS = "loss"
    DRAW = "draw"


class Colour(enum.StrEnum):
    WHITE = "white"
    BLACK = "black"


class IntegrationGame(Base, UUIDMixin, TimestampMixin):
    """Game imported from a linked platform account."""

    __tablename__ = "integration_games"
    __table_args__ = (
        Index("ix_integration_games_account_id", "account_id"),
        Index("ix_integration_games_played_at", "played_at"),
        Index("ix_integration_games_time_class", "time_class"),
        Index(
            "uq_integration_games_account_platform_game",
            "account_id",
            "platform_game_id",
            unique=True,
        ),
        Index("uq_integration_games_game_id", "game_id", unique=True),
    )

    account_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("integration_accounts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    game_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("games.id", ondelete="CASCADE"), nullable=False
    )
    platform_game_id: Mapped[str] = mapped_column(String(100), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    time_control: Mapped[str] = mapped_column(String(50), nullable=False)
    time_class: Mapped[TimeClass] = mapped_column(
        SQLEnum(TimeClass), nullable=False, index=True
    )
    rated: Mapped[bool] = mapped_column(default=True, nullable=False)
    result: Mapped[Result] = mapped_column(
        SQLEnum(Result), nullable=False
    )
    colour: Mapped[Colour] = mapped_column(
        SQLEnum(Colour), nullable=False
    )
    opponent_name: Mapped[str] = mapped_column(String(100), nullable=False)
    opponent_rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    played_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, index=True
    )
    opening: Mapped[str | None] = mapped_column(String(100), nullable=True)
    eco: Mapped[str | None] = mapped_column(String(10), nullable=True)
    termination: Mapped[str | None] = mapped_column(String(50), nullable=True)

    account = relationship("IntegrationAccount", back_populates="games")
    game = relationship("Game", back_populates="integration_games", lazy="selectin")

    def __repr__(self) -> str:
        return (
            f"<IntegrationGame(id={self.id}, platform_game_id={self.platform_game_id}, "
            f"result={self.result})>"
        )
