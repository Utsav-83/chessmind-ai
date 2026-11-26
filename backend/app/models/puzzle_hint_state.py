"""Per-user progressive hint count for the current puzzle practice session."""

import uuid

from sqlalchemy import ForeignKey, Integer
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin


class PuzzleHintState(Base, TimestampMixin):
    __tablename__ = "puzzle_hint_states"

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    puzzle_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("puzzles.id", ondelete="CASCADE"), primary_key=True
    )
    hints_used: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
