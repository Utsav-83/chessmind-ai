from datetime import date

from sqlalchemy import Date, Index, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, UUIDMixin


class HistoricalCandidate(Base, UUIDMixin):
    __tablename__ = "historical_candidates"
    __table_args__ = (
        Index("ix_historical_candidates_white_black", "white", "black"),
        Index("ix_historical_candidates_source_ref", "source_ref"),
    )

    source_name: Mapped[str] = mapped_column(String(255), nullable=False)
    source_ref: Mapped[str] = mapped_column(String(255), nullable=False)
    white: Mapped[str] = mapped_column(String(255), nullable=False)
    black: Mapped[str] = mapped_column(String(255), nullable=False)
    event: Mapped[str | None] = mapped_column(String(255), nullable=True)
    played_at: Mapped[date | None] = mapped_column(Date, nullable=True)
    round: Mapped[str | None] = mapped_column(String(50), nullable=True)
    result: Mapped[str | None] = mapped_column(String(20), nullable=True)
    pgn_ref: Mapped[str] = mapped_column(String(255), nullable=False)

    def __repr__(self) -> str:
        return (
            f"<HistoricalCandidate(id={self.id}, "
            f"white={self.white}, black={self.black}, "
            f"event={self.event})>"
        )
