"""Store worker liveness when the queue is idle.

Revision ID: 0005
Revises: aece323e57a5
"""

from alembic import op
import sqlalchemy as sa

revision: str = "0005"
down_revision: str | None = "aece323e57a5"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "worker_heartbeats",
        sa.Column("worker_id", sa.String(length=100), primary_key=True),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("worker_heartbeats")
