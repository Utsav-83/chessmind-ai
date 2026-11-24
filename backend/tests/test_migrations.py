"""Tests that the schema comes from `alembic upgrade head` and matches the models.

Covers:
- migration 0002: puzzle owner FK CASCADE on user delete
- step 4 guarantees: alembic check reports no drift, the DB is at head,
  core API flows work against the migrated schema, and deleting a user
  removes games, game_moves and puzzles.
"""

import uuid

import pytest
from sqlalchemy import inspect, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.game import Game
from app.models.game_move import GameMove
from app.models.puzzle import Puzzle
from app.models.puzzle_attempt import PuzzleAttempt
from app.models.user import User
from tests.conftest import run_alembic


class TestPuzzleOwnerCascade:
    """Tests for the puzzle owner FK CASCADE migration."""

    @pytest.mark.asyncio
    async def test_delete_user_cascades_to_puzzles_and_attempts(
        self, db_session: AsyncSession
    ) -> None:
        """Test that deleting a user deletes their puzzles and attempts,
        and none become public or null-owned."""
        # Create two users
        user1 = User(
            email="user1@example.com",
            password_hash="hash1",
            display_name="User 1",
        )
        user2 = User(
            email="user2@example.com",
            password_hash="hash2",
            display_name="User 2",
        )
        db_session.add_all([user1, user2])
        await db_session.flush()

        # Create puzzles owned by user1
        puzzle1 = Puzzle(
            owner_user_id=user1.id,
            fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
            side_to_move="white",
            theme="test_theme",
            difficulty="easy",
            solution_json={"moves": ["e2e4"]},
            verification_status="verified",
        )
        puzzle2 = Puzzle(
            owner_user_id=user1.id,
            fen="rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
            side_to_move="black",
            theme="test_theme",
            difficulty="medium",
            solution_json={"moves": ["e7e5"]},
            verification_status="verified",
        )
        db_session.add_all([puzzle1, puzzle2])
        await db_session.flush()

        # Create attempts by user1 on those puzzles
        attempt1 = PuzzleAttempt(
            user_id=user1.id,
            puzzle_id=puzzle1.id,
            submitted_moves=["e2e4"],
            is_correct=True,
            status="correct",
            hints_used=0,
        )
        attempt2 = PuzzleAttempt(
            user_id=user1.id,
            puzzle_id=puzzle2.id,
            submitted_moves=["e7e5"],
            is_correct=False,
            status="incorrect",
            hints_used=1,
        )
        db_session.add_all([attempt1, attempt2])
        await db_session.commit()

        # Verify initial state
        puzzles_before = await db_session.execute(
            select(Puzzle).where(Puzzle.owner_user_id == user1.id)
        )
        assert len(puzzles_before.scalars().all()) == 2

        attempts_before = await db_session.execute(
            select(PuzzleAttempt).where(PuzzleAttempt.user_id == user1.id)
        )
        assert len(attempts_before.scalars().all()) == 2

        # Delete user1
        await db_session.delete(user1)
        await db_session.commit()

        # Verify puzzles are deleted (not left as public/null)
        puzzles_after = await db_session.execute(
            select(Puzzle).where(Puzzle.owner_user_id == user1.id)
        )
        assert len(puzzles_after.scalars().all()) == 0

        # Verify attempts are deleted
        attempts_after = await db_session.execute(
            select(PuzzleAttempt).where(PuzzleAttempt.user_id == user1.id)
        )
        assert len(attempts_after.scalars().all()) == 0

        # Verify user2's data is untouched
        user2_check = await db_session.get(User, user2.id)
        assert user2_check is not None

        # Verify no puzzles have null owner_user_id (no public puzzles created)
        null_owner_puzzles = await db_session.execute(
            select(Puzzle).where(Puzzle.owner_user_id.is_(None))
        )
        assert len(null_owner_puzzles.scalars().all()) == 0


class TestUserScopedTablesFKPolicy:
    """Test that all user-scoped tables have CASCADE on user_id/owner_user_id
    except those on an explicit allowlist with documented reasons."""

    # Allowlist of tables that intentionally don't use CASCADE on user_id/owner_user_id
    # Format: (table_name, column_name, reason)
    ALLOWLIST = [
        (
            "audit_events",
            "user_id",
            "Audit trail must survive user deletion for security/compliance",
        ),
        (
            "recommendations",
            "puzzle_id",
            "Puzzle may be deleted independently; recommendation remains as orphan",
        ),
        (
            "recommendations",
            "player_profile_id",
            "Player profile deletion shouldn't cascade to recommendations",
        ),
    ]

    @pytest.mark.asyncio
    async def test_all_user_scoped_tables_have_cascade_or_allowlisted(
        self, db_session: AsyncSession
    ) -> None:
        """Inspect all tables and verify user_id/owner_user_id FKs are CASCADE
        unless explicitly allowlisted."""
        # Use conn.run_sync to inspect the database schema
        async with db_session.bind.connect() as conn:
            def run_inspection(sync_conn):
                inspector = inspect(sync_conn)
                all_tables = inspector.get_table_names()

                errors = []

                for table_name in all_tables:
                    if table_name in ("alembic_version", "spatial_ref_sys"):
                        continue  # Skip system tables

                    fks = inspector.get_foreign_keys(table_name)
                    for fk in fks:
                        constrained_cols = fk.get("constrained_columns", [])
                        referred_table = fk.get("referred_table")
                        ondelete = fk.get("options", {}).get("ondelete", "NO ACTION")

                        # Check if this FK references users table
                        if referred_table == "users":
                            for col in constrained_cols:
                                if col in ("user_id", "owner_user_id"):
                                    is_allowlisted = any(
                                        a[0] == table_name and a[1] == col
                                        for a in self.ALLOWLIST
                                    )
                                    if not is_allowlisted:
                                        if ondelete != "CASCADE":
                                            errors.append(
                                                f"Table '{table_name}', column '{col}' "
                                                f"references users.id with ondelete="
                                                f"'{ondelete}' but should be CASCADE. "
                                                f"Add to ALLOWLIST with reason if intentional."
                                            )

                return errors

            errors = await conn.run_sync(run_inspection)

        if errors:
            pytest.fail("\n".join(errors))


class TestMigratedSchemaIsSourceOfTruth:
    """The test database is built only by `alembic upgrade head`, and the
    app's core flows must work against that migrated schema."""

    @pytest.mark.asyncio
    async def test_alembic_check_reports_no_drift(self, test_engine) -> None:
        """`alembic check` exits 0: migrations define exactly the model schema.

        test_engine is requested for ordering only - it guarantees the schema
        exists (built by `alembic upgrade head`) before check runs.
        """
        result = run_alembic("check", check=False)
        output = result.stdout + result.stderr
        assert result.returncode == 0, f"alembic check detected drift:\n{output}"
        assert "No new upgrade operations detected" in output

    @pytest.mark.asyncio
    async def test_alembic_version_is_head(self, db_session: AsyncSession) -> None:
        """The migrated test database sits at the current head revision."""
        version = (
            await db_session.execute(text("SELECT version_num FROM alembic_version"))
        ).scalar()
        heads = run_alembic("heads").stdout
        assert version is not None, "alembic_version table is empty"
        assert version in heads, f"alembic_version {version!r} not in heads: {heads!r}"

    @pytest.mark.asyncio
    async def test_upload_mate_pgn_via_api_on_migrated_schema(
        self,
        client,
        auth_token: str,
        uploaded_game_id: str,
    ) -> None:
        """Upload valid_mate.pgn through the API and read back all 7 plies.

        Exercises register (enum-bound user insert), PGN parse (games enum
        labels), game_moves rows (new in 0003) and GET /games/{id}.
        """
        response = await client.get(f"/api/v1/games/{uploaded_game_id}")
        assert response.status_code == 200, response.text
        moves = response.json()["moves"]
        assert len(moves) == 7, [m["san"] for m in moves]
        assert moves[6]["san"] == "Qxf7#"

    @pytest.mark.asyncio
    async def test_delete_user_cascades_to_games_and_game_moves(
        self, db_session: AsyncSession
    ) -> None:
        """Deleting a user deletes their games, game_moves and puzzles
        (DB-level ON DELETE CASCADE, exercised via the app's ORM delete path)."""
        user = User(
            email=f"cascade-{uuid.uuid4().hex[:12]}@example.com",
            password_hash="hash",
            display_name="Cascade",
        )
        db_session.add(user)
        await db_session.flush()
        user_id = user.id

        game = Game(
            user_id=user_id,
            source_type="upload",
            players={"white": "White Player", "black": "Black Player"},
            pgn_text="1. e4 e5 1-0",
        )
        db_session.add(game)
        await db_session.flush()
        game_id = game.id

        start_fen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
        after_e4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
        db_session.add_all(
            [
                GameMove(
                    game_id=game_id,
                    ply=1,
                    san="e4",
                    uci="e2e4",
                    fen_before=start_fen,
                    fen_after=after_e4,
                ),
                GameMove(
                    game_id=game_id,
                    ply=2,
                    san="e5",
                    uci="e7e5",
                    fen_before=after_e4,
                    fen_after=start_fen,
                ),
            ]
        )

        puzzle = Puzzle(
            owner_user_id=user_id,
            fen=start_fen,
            side_to_move="white",
            theme="cascade_theme",
            difficulty="easy",
            solution_json={"moves": ["e2e4"]},
            verification_status="verified",
        )
        db_session.add(puzzle)
        await db_session.commit()

        # Sanity: all rows exist before the delete.
        assert (
            await db_session.scalar(
                select(Game.id).where(Game.user_id == user_id)
            )
            is not None
        )
        assert (
            await db_session.scalar(
                select(GameMove.id).where(GameMove.game_id == game_id)
            )
            is not None
        )
        assert (
            await db_session.scalar(
                select(Puzzle.id).where(Puzzle.owner_user_id == user_id)
            )
            is not None
        )

        # Delete via the same path auth.py uses (ORM delete -> DB cascade).
        user = await db_session.get(User, user_id)
        assert user is not None
        await db_session.delete(user)
        await db_session.commit()

        games_after = await db_session.execute(
            select(Game).where(Game.user_id == user_id)
        )
        assert games_after.scalars().all() == []

        moves_after = await db_session.execute(
            select(GameMove).where(GameMove.game_id == game_id)
        )
        assert moves_after.scalars().all() == []

        puzzles_after = await db_session.execute(
            select(Puzzle).where(Puzzle.owner_user_id == user_id)
        )
        assert puzzles_after.scalars().all() == []
