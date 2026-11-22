"""Close model/schema drift: tables, indexes, attempted_at, users email, enum labels

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-21

Closes every difference ``alembic check`` reports between the migrations and
the SQLAlchemy models, plus one difference alembic cannot see: 0001 hand-wrote
enum labels as lowercase values while the model metadata (and therefore every
ORM bind) uses member names, so inserts failed on a migrated schema.

DDL that a legacy ``create_all`` + ``alembic stamp`` database may already
have (tables, indexes, attempted_at) is guarded with inspector checks so
``upgrade head`` heals those databases instead of failing on
"already exists".

"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by alembic.
revision: str = "0003"
down_revision: str | None = "0002"
branch_labels = None
depends_on = None

# Enum types whose labels must be the model's member names (uppercase).
# (type_name, table, column) - labels are derived from ENUM_LABELS below.
ENUM_SWAPS: list[tuple[str, str, str]] = [
    ("attemptstatus", "puzzle_attempts", "status"),
    ("difficulty", "puzzles", "difficulty"),
    ("jobstatus", "analysis_jobs", "status"),
    ("jobtype", "analysis_jobs", "job_type"),
    ("label", "position_analyses", "label"),
    ("recommendationstatus", "recommendations", "status"),
    ("sidetomove", "puzzles", "side_to_move"),
    ("sourcetype", "games", "source_type"),
    ("usercolor", "games", "user_color"),
    ("validationstatus", "explanations", "validation_status"),
    ("verificationstatus", "puzzles", "verification_status"),
]

# Model-defined labels (member names) for every swapped type. The lowercase
# 0001 labels are exactly label.lower() for each entry (verified against the
# live database), so the swap casts use upper()/lower() in USING.
ENUM_LABELS: dict[str, list[str]] = {
    "attemptstatus": ["INCORRECT", "IN_PROGRESS", "CORRECT", "GAVE_UP"],
    "difficulty": ["EASY", "MEDIUM", "HARD"],
    "jobstatus": ["QUEUED", "RUNNING", "COMPLETED", "FAILED", "CANCELLED"],
    "jobtype": ["ANALYSIS", "EXPLAIN", "PUZZLE_VERIFY"],
    "label": ["BEST", "GOOD", "INACCURACY", "MISTAKE", "BLUNDER"],
    "recommendationstatus": ["PENDING", "IN_PROGRESS", "COMPLETED", "DISMISSED"],
    "sidetomove": ["WHITE", "BLACK"],
    "sourcetype": ["UPLOAD", "HISTORICAL"],
    "usercolor": ["WHITE", "BLACK", "UNKNOWN"],
    "validationstatus": ["VALID", "REGENERATED", "FAILED", "FALLBACK"],
    "verificationstatus": ["PENDING", "VERIFIED", "REJECTED_AMBIGUOUS", "REJECTED_UNSTABLE"],
}

# Single-column indexes the models declare with index=True but 0001 omitted.
# (index_name, table, column)
SINGLE_INDEXES: list[tuple[str, str, str]] = [
    ("ix_audit_events_user_id", "audit_events", "user_id"),
    ("ix_games_user_id", "games", "user_id"),
    ("ix_position_analyses_game_id", "position_analyses", "game_id"),
    ("ix_puzzle_attempts_user_id", "puzzle_attempts", "user_id"),
    ("ix_puzzles_theme", "puzzles", "theme"),
    ("ix_recommendations_user_id", "recommendations", "user_id"),
]


def _swap_enum(name: str, table: str, column: str, labels: list[str], case: str) -> None:
    """Replace enum type ``name`` on ``table.column`` with new labels.

    ``case`` is "upper" (upgrade: lowercase 0001 labels -> model names) or
    "lower" (downgrade: back to the 0001 labels). The USING cast normalises
    the existing labels because text -> enum requires an exact label match.
    """
    new_name = f"{name}_new"
    labels_sql = ", ".join(f"'{label}'" for label in labels)
    cast = f"{case}({column}::text)"
    op.execute(f"CREATE TYPE {new_name} AS ENUM ({labels_sql})")
    op.execute(
        f"ALTER TABLE {table} ALTER COLUMN {column} TYPE {new_name} "
        f"USING {cast}::{new_name}"
    )
    op.execute(f"DROP TYPE {name}")
    op.execute(f"ALTER TYPE {new_name} RENAME TO {name}")


def upgrade() -> None:
    insp = sa.inspect(op.get_bind())

    # evaluations table (model: id, perspective, cp, mate_in; cp is Integer
    # per AGENTS.md rule 4 - centipawns are stored as int). Skipped when a
    # legacy create_all database already has the table.
    if not insp.has_table("evaluations"):
        op.create_table(
            "evaluations",
            sa.Column(
                "id",
                postgresql.UUID(as_uuid=True),
                primary_key=True,
                default=sa.text("gen_random_uuid()"),
            ),
            sa.Column(
                "perspective",
                sa.Enum("WHITE", name="evaluationperspective"),
                nullable=False,
            ),
            sa.Column("cp", sa.Integer(), nullable=True),
            sa.Column("mate_in", sa.Integer(), nullable=True),
        )

    # game_moves table (model: per-ply san/uci/fen for GET /games/{id}).
    if not insp.has_table("game_moves"):
        op.create_table(
            "game_moves",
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
            sa.Column("ply", sa.Integer(), nullable=False),
            sa.Column("san", sa.String(20), nullable=False),
            sa.Column("uci", sa.String(20), nullable=False),
            sa.Column("fen_before", sa.String(255), nullable=False),
            sa.Column("fen_after", sa.String(255), nullable=False),
        )
    if not insp.has_index("game_moves", "ix_game_moves_game_id"):
        op.create_index("ix_game_moves_game_id", "game_moves", ["game_id"])
    if not insp.has_index("game_moves", "ix_game_moves_game_id_ply"):
        op.create_index("ix_game_moves_game_id_ply", "game_moves", ["game_id", "ply"])

    # Single-column indexes the models declare with index=True but 0001 omitted.
    for name, table, column in SINGLE_INDEXES:
        if not insp.has_index(table, name):
            op.create_index(name, table, [column])

    # puzzle_attempts.attempted_at: model column missing from 0001. Added
    # nullable, backfilled from created_at, then made NOT NULL (the model's
    # default is python-side, so no server default - matching the model).
    puzzle_attempt_cols = {c["name"] for c in insp.get_columns("puzzle_attempts")}
    if "attempted_at" not in puzzle_attempt_cols:
        op.add_column(
            "puzzle_attempts",
            sa.Column("attempted_at", sa.DateTime(timezone=True), nullable=True),
        )
    op.execute(
        "UPDATE puzzle_attempts SET attempted_at = created_at WHERE attempted_at IS NULL"
    )
    op.alter_column(
        "puzzle_attempts",
        "attempted_at",
        existing_type=sa.DateTime(timezone=True),
        nullable=False,
    )
    # 0001 named the composite index after attempted_at but built it on
    # created_at; the model (and SDD section 6) require (user_id, attempted_at).
    if insp.has_index("puzzle_attempts", "ix_puzzle_attempts_user_id_attempted_at"):
        op.drop_index(
            "ix_puzzle_attempts_user_id_attempted_at",
            table_name="puzzle_attempts",
        )
    op.create_index(
        "ix_puzzle_attempts_user_id_attempted_at",
        "puzzle_attempts",
        ["user_id", "attempted_at"],
    )

    # users.email: model shape is a unique index (unique=True + index=True on
    # the column), not a separate unique constraint plus a non-unique index.
    unique_constraints = {c["name"] for c in insp.get_unique_constraints("users")}
    if "users_email_key" in unique_constraints:
        op.drop_constraint("users_email_key", "users", type_="unique")
    if insp.has_index("users", "ix_users_email"):
        op.drop_index("ix_users_email", table_name="users")
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    # Centipawn columns are Integer (AGENTS.md rule 4). 0001 created the
    # position_analyses ones as Float and legacy create_all databases may
    # have evaluations.cp as Float too; ALTER TYPE no-ops when already int.
    op.alter_column("position_analyses", "eval_before_cp", type_=sa.Integer())
    op.alter_column("position_analyses", "eval_after_cp", type_=sa.Integer())
    op.alter_column("evaluations", "cp", type_=sa.Integer())

    # Enum labels: 0001 wrote lowercase values; the model metadata and every
    # ORM bind use member names. Without this, INSERTs fail on a migrated
    # schema (alembic check cannot see label differences).
    for name, table, column in ENUM_SWAPS:
        _swap_enum(name, table, column, ENUM_LABELS[name], "upper")


def downgrade() -> None:
    # Centipawn columns back to the 0001 Float shape (evaluations.cp is
    # dropped with its table below).
    op.alter_column("position_analyses", "eval_before_cp", type_=sa.Float())
    op.alter_column("position_analyses", "eval_after_cp", type_=sa.Float())

    # Enum labels back to the 0001 lowercase values.
    for name, table, column in reversed(ENUM_SWAPS):
        _swap_enum(name, table, column, [label.lower() for label in ENUM_LABELS[name]], "lower")

    # users.email back to constraint + non-unique index.
    op.drop_index("ix_users_email", table_name="users")
    op.create_index("ix_users_email", "users", ["email"])
    op.create_unique_constraint("users_email_key", "users", ["email"])

    # puzzle_attempts back to 0001 shape.
    op.drop_index(
        "ix_puzzle_attempts_user_id_attempted_at",
        table_name="puzzle_attempts",
    )
    op.create_index(
        "ix_puzzle_attempts_user_id_attempted_at",
        "puzzle_attempts",
        ["user_id", "created_at"],
    )
    op.drop_column("puzzle_attempts", "attempted_at")

    # Single-column indexes added by upgrade().
    op.drop_index("ix_recommendations_user_id", table_name="recommendations")
    op.drop_index("ix_puzzles_theme", table_name="puzzles")
    op.drop_index("ix_puzzle_attempts_user_id", table_name="puzzle_attempts")
    op.drop_index("ix_position_analyses_game_id", table_name="position_analyses")
    op.drop_index("ix_games_user_id", table_name="games")
    op.drop_index("ix_audit_events_user_id", table_name="audit_events")

    # game_moves and evaluations.
    op.drop_index("ix_game_moves_game_id_ply", table_name="game_moves")
    op.drop_index("ix_game_moves_game_id", table_name="game_moves")
    op.drop_table("game_moves")
    op.drop_table("evaluations")
    # drop_table leaves the enum type behind; remove it so upgrade() can
    # recreate evaluationperspective on the next run.
    op.execute("DROP TYPE evaluationperspective")
