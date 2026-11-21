"""Tests for migration 0002: puzzle owner FK CASCADE on user delete."""

import pytest
from sqlalchemy import inspect, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.puzzle import Puzzle
from app.models.puzzle_attempt import PuzzleAttempt
from app.models.user import User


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
        ("audit_events", "user_id", "Audit trail must survive user deletion for security/compliance"),
        ("recommendations", "puzzle_id", "Puzzle may be deleted independently; recommendation remains as orphan"),
        ("recommendations", "player_profile_id", "Player profile deletion shouldn't cascade to recommendations"),
    ]

    @pytest.mark.asyncio
    async def test_all_user_scoped_tables_have_cascade_or_allowlisted(
        self, db_session: AsyncSession
    ) -> None:
        """Inspect all tables and verify user_id/owner_user_id FKs are CASCADE
        unless explicitly allowlisted."""
        from sqlalchemy import inspect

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
                                                f"Table '{table_name}', column '{col}' references "
                                                f"users.id with ondelete='{ondelete}' but should be CASCADE. "
                                                f"Add to ALLOWLIST with reason if intentional."
                                            )

                return errors

            errors = await conn.run_sync(run_inspection)

        if errors:
            pytest.fail("\n".join(errors))


# Required imports for the test file
from sqlalchemy import select