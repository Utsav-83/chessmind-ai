"""Persist puzzle verification details and per-user hint progression.

Revision ID: 0006
Revises: 0005
"""

from alembic import op
import sqlalchemy as sa

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        "ALTER TYPE verificationstatus ADD VALUE IF NOT EXISTS 'REJECTED_NOT_WINNING'"
    )
    op.execute(
        "ALTER TYPE verificationstatus ADD VALUE IF NOT EXISTS 'REJECTED_ILLEGAL_SOLUTION'"
    )
    op.add_column("puzzles", sa.Column("verification_reason", sa.String(32), nullable=True))
    op.add_column("puzzles", sa.Column("verification_depth", sa.Integer(), nullable=True))
    op.add_column("puzzles", sa.Column("engine_version", sa.String(100), nullable=True))
    op.create_table(
        "puzzle_hint_states",
        sa.Column("user_id", sa.UUID(), nullable=False),
        sa.Column("puzzle_id", sa.UUID(), nullable=False),
        sa.Column("hints_used", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["puzzle_id"], ["puzzles.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "puzzle_id"),
    )


def downgrade() -> None:
    op.drop_table("puzzle_hint_states")
    op.drop_column("puzzles", "engine_version")
    op.drop_column("puzzles", "verification_depth")
    op.drop_column("puzzles", "verification_reason")
