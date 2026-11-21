"""Initial migration

Revision ID: 0001
Revises:
Create Date: 2026-11-17

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "0001"
down_revision: str | None = None
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Create enum types
    op.execute("CREATE TYPE sourcetype AS ENUM ('upload', 'historical')")
    op.execute("CREATE TYPE usercolor AS ENUM ('white', 'black', 'unknown')")
    op.execute(
        "CREATE TYPE jobstatus AS ENUM ('queued', 'running', 'completed', 'failed', 'cancelled')"
    )
    op.execute("CREATE TYPE jobtype AS ENUM ('analysis', 'explain', 'puzzle_verify')")
    op.execute("CREATE TYPE label AS ENUM ('best', 'good', 'inaccuracy', 'mistake', 'blunder')")
    op.execute("CREATE TYPE evaluationperspective AS ENUM ('white')")
    op.execute(
        "CREATE TYPE validationstatus AS ENUM ('valid', 'regenerated', 'failed', 'fallback')"
    )
    op.execute("CREATE TYPE sidetomove AS ENUM ('white', 'black')")
    op.execute("CREATE TYPE difficulty AS ENUM ('easy', 'medium', 'hard')")
    op.execute(
        "CREATE TYPE verificationstatus AS ENUM "
        "('pending', 'verified', 'rejected_ambiguous', 'rejected_unstable')"
    )
    op.execute(
        "CREATE TYPE attemptstatus AS ENUM ('incorrect', 'in_progress', 'correct', 'gave_up')"
    )
    op.execute(
        "CREATE TYPE recommendationstatus AS ENUM "
        "('pending', 'in_progress', 'completed', 'dismissed')"
    )

    # users table
    op.create_table(
        "users",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("email", sa.String(255), unique=True, nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("display_name", sa.String(100), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_users_email", "users", ["email"])

    # games table
    op.create_table(
        "games",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "source_type", sa.Enum("upload", "historical", name="sourcetype"), nullable=False
        ),
        sa.Column("source_name", sa.String(255), nullable=True),
        sa.Column("source_url", sa.Text, nullable=True),
        sa.Column("players", postgresql.JSONB, nullable=False),
        sa.Column("event", sa.String(255), nullable=True),
        sa.Column("played_at", sa.Date, nullable=True),
        sa.Column("round", sa.String(50), nullable=True),
        sa.Column("result", sa.String(20), nullable=True),
        sa.Column(
            "user_color", sa.Enum("white", "black", "unknown", name="usercolor"), nullable=True
        ),
        sa.Column("pgn_text", sa.Text, nullable=False),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_games_user_id_created_at", "games", ["user_id", "created_at"])

    # analysis_jobs table
    op.create_table(
        "analysis_jobs",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "game_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("games.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "status",
            sa.Enum("queued", "running", "completed", "failed", "cancelled", name="jobstatus"),
            nullable=False,
            default="queued",
        ),
        sa.Column("progress", sa.Float, nullable=False, default=0.0),
        sa.Column(
            "job_type",
            sa.Enum("analysis", "explain", "puzzle_verify", name="jobtype"),
            nullable=False,
            default="analysis",
        ),
        sa.Column("settings_json", postgresql.JSONB, nullable=False, default={}),
        sa.Column("engine_name", sa.String(100), nullable=True),
        sa.Column("engine_version", sa.String(100), nullable=True),
        sa.Column("depth", sa.Integer, nullable=True),
        sa.Column("time_limit_ms", sa.Integer, nullable=True),
        sa.Column("multipv", sa.Integer, nullable=True),
        sa.Column("error", sa.Text, nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_analysis_jobs_status_created_at", "analysis_jobs", ["status", "created_at"])
    op.create_index("ix_analysis_jobs_game_id", "analysis_jobs", ["game_id"])
    op.create_index("ix_analysis_jobs_user_id", "analysis_jobs", ["user_id"])

    # position_analyses table
    op.create_table(
        "position_analyses",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "game_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("games.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("ply", sa.Integer, nullable=False),
        sa.Column("fen", sa.String(255), nullable=False),
        sa.Column("played_move", sa.String(20), nullable=True),
        sa.Column("eval_before_cp", sa.Float, nullable=True),
        sa.Column("eval_before_mate", sa.Integer, nullable=True),
        sa.Column("eval_after_cp", sa.Float, nullable=True),
        sa.Column("eval_after_mate", sa.Integer, nullable=True),
        sa.Column("eval_loss", sa.Float, nullable=True),
        sa.Column("best_move", sa.String(20), nullable=True),
        sa.Column("pv", postgresql.ARRAY(sa.String(20)), nullable=False, default=[]),
        sa.Column("depth", sa.Integer, nullable=False),
        sa.Column("nodes", sa.Integer, nullable=False),
        sa.Column(
            "label",
            sa.Enum("best", "good", "inaccuracy", "mistake", "blunder", name="label"),
            nullable=False,
        ),
        sa.Column("is_critical", sa.Boolean, nullable=False, default=False),
    )
    op.create_index("ix_position_analyses_game_id_ply", "position_analyses", ["game_id", "ply"])

    # explanations table
    op.create_table(
        "explanations",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "position_analysis_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("position_analyses.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "game_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("games.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("model_name", sa.String(100), nullable=False),
        sa.Column("prompt_version", sa.String(50), nullable=False),
        sa.Column("explanation_json", postgresql.JSONB, nullable=False),
        sa.Column(
            "validation_status",
            sa.Enum("valid", "regenerated", "failed", "fallback", name="validationstatus"),
            nullable=False,
            default="valid",
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index(
        "ix_explanations_position_analysis_id", "explanations", ["position_analysis_id"]
    )
    op.create_index("ix_explanations_game_id", "explanations", ["game_id"])

    # puzzles table
    op.create_table(
        "puzzles",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "source_game_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("games.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "source_position_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("position_analyses.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "owner_user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("fen", sa.String(255), nullable=False),
        sa.Column("side_to_move", sa.Enum("white", "black", name="sidetomove"), nullable=False),
        sa.Column("theme", sa.String(50), nullable=False),
        sa.Column(
            "difficulty", sa.Enum("easy", "medium", "hard", name="difficulty"), nullable=False
        ),
        sa.Column("solution_json", postgresql.JSONB, nullable=False),
        sa.Column(
            "verification_status",
            sa.Enum(
                "pending",
                "verified",
                "rejected_ambiguous",
                "rejected_unstable",
                name="verificationstatus",
            ),
            nullable=False,
            default="pending",
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_puzzles_theme_difficulty", "puzzles", ["theme", "difficulty"])
    op.create_index("ix_puzzles_owner_user_id", "puzzles", ["owner_user_id"])
    op.create_index("ix_puzzles_source_game_id", "puzzles", ["source_game_id"])

    # puzzle_attempts table
    op.create_table(
        "puzzle_attempts",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "puzzle_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("puzzles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("submitted_moves", postgresql.ARRAY(sa.String(20)), nullable=False, default=[]),
        sa.Column("is_correct", sa.Boolean, nullable=False, default=False),
        sa.Column("hints_used", sa.Integer, nullable=False, default=0),
        sa.Column("duration_ms", sa.Integer, nullable=True),
        sa.Column(
            "status",
            sa.Enum("incorrect", "in_progress", "correct", "gave_up", name="attemptstatus"),
            nullable=False,
            default="incorrect",
        ),
        sa.Column("engine_reply", sa.String(20), nullable=True),
        sa.Column("solution_json", postgresql.JSONB, nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index(
        "ix_puzzle_attempts_user_id_attempted_at", "puzzle_attempts", ["user_id", "created_at"]
    )
    op.create_index("ix_puzzle_attempts_puzzle_id", "puzzle_attempts", ["puzzle_id"])

    # player_profiles table
    op.create_table(
        "player_profiles",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
            unique=True,
        ),
        sa.Column("theme_stats_json", postgresql.JSONB, nullable=False, default={}),
        sa.Column("confidence_json", postgresql.JSONB, nullable=False, default={}),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_player_profiles_user_id", "player_profiles", ["user_id"], unique=True)

    # recommendations table
    op.create_table(
        "recommendations",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "puzzle_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("puzzles.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "player_profile_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("player_profiles.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("theme", sa.String(50), nullable=False),
        sa.Column("reason", sa.String(500), nullable=False),
        sa.Column("priority", sa.Integer, nullable=False),
        sa.Column(
            "status",
            sa.Enum(
                "pending", "in_progress", "completed", "dismissed", name="recommendationstatus"
            ),
            nullable=False,
            default="pending",
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.Column(
            "updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_recommendations_user_id_status", "recommendations", ["user_id", "status"])
    op.create_index("ix_recommendations_puzzle_id", "recommendations", ["puzzle_id"])

    # audit_events table
    op.create_table(
        "audit_events",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column(
            "user_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("users.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("event_type", sa.String(100), nullable=False),
        sa.Column("entity_type", sa.String(50), nullable=False),
        sa.Column("entity_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("metadata_json", postgresql.JSONB, nullable=False, default={}),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
    )
    op.create_index("ix_audit_events_user_id_created_at", "audit_events", ["user_id", "created_at"])
    op.create_index("ix_audit_events_entity_type_id", "audit_events", ["entity_type", "entity_id"])

    # historical_candidates table
    op.create_table(
        "historical_candidates",
        sa.Column(
            "id",
            postgresql.UUID(as_uuid=True),
            primary_key=True,
            default=sa.text("gen_random_uuid()"),
        ),
        sa.Column("source_name", sa.String(255), nullable=False),
        sa.Column("source_ref", sa.String(255), nullable=False),
        sa.Column("white", sa.String(255), nullable=False),
        sa.Column("black", sa.String(255), nullable=False),
        sa.Column("event", sa.String(255), nullable=True),
        sa.Column("played_at", sa.Date, nullable=True),
        sa.Column("round", sa.String(50), nullable=True),
        sa.Column("result", sa.String(20), nullable=True),
        sa.Column("pgn_ref", sa.String(255), nullable=False),
    )
    op.create_index(
        "ix_historical_candidates_white_black", "historical_candidates", ["white", "black"]
    )
    op.create_index("ix_historical_candidates_source_ref", "historical_candidates", ["source_ref"])


def downgrade() -> None:
    op.drop_index("ix_historical_candidates_source_ref", table_name="historical_candidates")
    op.drop_index("ix_historical_candidates_white_black", table_name="historical_candidates")
    op.drop_table("historical_candidates")

    op.drop_index("ix_audit_events_entity_type_id", table_name="audit_events")
    op.drop_index("ix_audit_events_user_id_created_at", table_name="audit_events")
    op.drop_table("audit_events")

    op.drop_index("ix_recommendations_puzzle_id", table_name="recommendations")
    op.drop_index("ix_recommendations_user_id_status", table_name="recommendations")
    op.drop_table("recommendations")

    op.drop_index("ix_player_profiles_user_id", table_name="player_profiles")
    op.drop_table("player_profiles")

    op.drop_index("ix_puzzle_attempts_puzzle_id", table_name="puzzle_attempts")
    op.drop_index("ix_puzzle_attempts_user_id_attempted_at", table_name="puzzle_attempts")
    op.drop_table("puzzle_attempts")

    op.drop_index("ix_puzzles_source_game_id", table_name="puzzles")
    op.drop_index("ix_puzzles_owner_user_id", table_name="puzzles")
    op.drop_index("ix_puzzles_theme_difficulty", table_name="puzzles")
    op.drop_table("puzzles")

    op.drop_index("ix_explanations_game_id", table_name="explanations")
    op.drop_index("ix_explanations_position_analysis_id", table_name="explanations")
    op.drop_table("explanations")

    op.drop_index("ix_position_analyses_game_id_ply", table_name="position_analyses")
    op.drop_table("position_analyses")

    op.drop_index("ix_analysis_jobs_user_id", table_name="analysis_jobs")
    op.drop_index("ix_analysis_jobs_game_id", table_name="analysis_jobs")
    op.drop_index("ix_analysis_jobs_status_created_at", table_name="analysis_jobs")
    op.drop_table("analysis_jobs")

    op.drop_index("ix_games_user_id_created_at", table_name="games")
    op.drop_table("games")

    op.drop_index("ix_users_email", table_name="users")
    op.drop_table("users")

    # Drop enum types
    op.execute("DROP TYPE IF EXISTS sourcetype")
    op.execute("DROP TYPE IF EXISTS usercolor")
    op.execute("DROP TYPE IF EXISTS jobstatus")
    op.execute("DROP TYPE IF EXISTS jobtype")
    op.execute("DROP TYPE IF EXISTS label")
    op.execute("DROP TYPE IF EXISTS evaluationperspective")
    op.execute("DROP TYPE IF EXISTS validationstatus")
    op.execute("DROP TYPE IF EXISTS sidetomove")
    op.execute("DROP TYPE IF EXISTS difficulty")
    op.execute("DROP TYPE IF EXISTS verificationstatus")
    op.execute("DROP TYPE IF EXISTS attemptstatus")
    op.execute("DROP TYPE IF EXISTS recommendationstatus")
