import uuid

from sqlalchemy import ForeignKey, Index
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class PlayerProfile(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "player_profiles"
    __table_args__ = (
        Index("ix_player_profiles_user_id", "user_id", unique=True),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True
    )
    theme_stats_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)
    confidence_json: Mapped[dict] = mapped_column(JSONB, nullable=False, default=dict)

    user = relationship("User", back_populates="player_profile")
    recommendations = relationship(
        "Recommendation", back_populates="player_profile", lazy="dynamic"
    )

    def __repr__(self) -> str:
        return f"<PlayerProfile(id={self.id}, user_id={self.user_id})>"
