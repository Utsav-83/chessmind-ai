"""Puzzle owner FK cascades on user delete

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-21

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0002"
down_revision: str | None = "0001"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.drop_constraint("puzzles_owner_user_id_fkey", "puzzles", type_="foreignkey")
    op.create_foreign_key(
        "puzzles_owner_user_id_fkey",
        "puzzles",
        "users",
        ["owner_user_id"],
        ["id"],
        ondelete="CASCADE",
    )


def downgrade() -> None:
    op.drop_constraint("puzzles_owner_user_id_fkey", "puzzles", type_="foreignkey")
    op.create_foreign_key(
        "puzzles_owner_user_id_fkey",
        "puzzles",
        "users",
        ["owner_user_id"],
        ["id"],
        ondelete="SET NULL",
    )
