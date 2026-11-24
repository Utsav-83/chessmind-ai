"""Add worker heartbeat to analysis_jobs

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-24

Adds heartbeat_at column to analysis_jobs for worker heartbeat tracking.
Jobs with heartbeat older than 60 seconds are considered stale and requeued.
"""
import sqlalchemy as sa
from alembic import op

# revision identifiers, used by alembic.
revision: str = "0004"
down_revision: str | None = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Add heartbeat_at column to analysis_jobs
    op.add_column(
        "analysis_jobs",
        sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=True),
    )
    # Index for finding stale jobs
    op.create_index(
        "ix_analysis_jobs_heartbeat_at", "analysis_jobs", ["heartbeat_at"]
    )


def downgrade() -> None:
    op.drop_index("ix_analysis_jobs_heartbeat_at", table_name="analysis_jobs")
    op.drop_column("analysis_jobs", "heartbeat_at")