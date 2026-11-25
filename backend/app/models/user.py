from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDMixin


class User(Base, UUIDMixin, TimestampMixin):
    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[str | None] = mapped_column(String(100), nullable=True)

    # passive_deletes: the database enforces ON DELETE (CASCADE / SET NULL),
    # so the ORM must not try to null foreign keys of loaded children when a
    # user row is deleted (games.user_id is NOT NULL and would violate).
    games = relationship("Game", back_populates="user", lazy="dynamic", passive_deletes=True)
    analysis_jobs = relationship(
        "AnalysisJob", back_populates="user", lazy="dynamic", passive_deletes=True
    )
    puzzle_attempts = relationship(
        "PuzzleAttempt", back_populates="user", lazy="dynamic", passive_deletes=True
    )
    player_profile = relationship(
        "PlayerProfile", back_populates="user", uselist=False, lazy="selectin",
        passive_deletes=True,
    )
    recommendations = relationship(
        "Recommendation", back_populates="user", lazy="dynamic", passive_deletes=True
    )
    audit_events = relationship(
        "AuditEvent", back_populates="user", lazy="dynamic", passive_deletes=True
    )
    integration_accounts = relationship(
        "IntegrationAccount", back_populates="user", lazy="dynamic", passive_deletes=True
    )

    def __repr__(self) -> str:
        return f"<User(id={self.id}, email={self.email})>"
