"""Allow integration sync jobs to reference integration accounts.

Revision ID: 0007
Revises: 0006
"""

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.alter_column(
        "analysis_jobs",
        "game_id",
        existing_type=sa.UUID(),
        nullable=True,
    )
    op.add_column(
        "analysis_jobs",
        sa.Column("integration_account_id", sa.UUID(), nullable=True),
    )
    op.create_foreign_key(
        "fk_analysis_jobs_integration_account_id_integration_accounts",
        "analysis_jobs",
        "integration_accounts",
        ["integration_account_id"],
        ["id"],
        ondelete="CASCADE",
    )
    op.create_index(
        "ix_analysis_jobs_integration_account_id",
        "analysis_jobs",
        ["integration_account_id"],
        unique=False,
    )


def downgrade() -> None:
    # Jobs without a game are integration sync jobs and cannot survive this downgrade.
    op.execute("DELETE FROM analysis_jobs WHERE game_id IS NULL")
    op.drop_index("ix_analysis_jobs_integration_account_id", table_name="analysis_jobs")
    op.drop_constraint(
        "fk_analysis_jobs_integration_account_id_integration_accounts",
        "analysis_jobs",
        type_="foreignkey",
    )
    op.drop_column("analysis_jobs", "integration_account_id")
    op.alter_column(
        "analysis_jobs",
        "game_id",
        existing_type=sa.UUID(),
        nullable=False,
    )
