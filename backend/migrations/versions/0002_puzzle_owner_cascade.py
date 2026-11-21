"""Puzzle owner FK cascades on user delete

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-21

"""
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0002"
down_revision: str = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Drop the existing foreign key constraint with SET NULL
    op.drop_constraint(
        "puzzles_owner_user_id_fkey",
        "puzzles",
        type_="foreignkey"
    )
    # Create new foreign key with CASCADE
    op.create_foreign_key(
        "puzzles_owner_user_id_fkey",
        "puzzles",
        "users",
        ["owner_user_id"],
        ["id"],
        ondelete="CASCADE"
    )


def downgrade() -> None:
    # Drop the CASCADE foreign key
    op.drop_constraint(
        "puzzles_owner_user_id_fkey",
        "puzzles",
        type_="foreignkey"
    )
    # Recreate the SET NULL foreign key
    op.create_foreign_key(
        "puzzles_owner_user_id_fkey",
        "puzzles",
        "users",
        ["owner_user_id"],
        ["id"],
        ondelete="SET NULL"
    )