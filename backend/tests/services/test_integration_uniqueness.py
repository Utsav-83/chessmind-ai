"""DB-level uniqueness for integration accounts and games (blocking).

Covers:
- duplicate connect (including different casing) -> IntegrityError / AlreadyLinkedError
- two concurrent connects for one user -> exactly one succeeds
- re-sync importing zero duplicates (ON CONFLICT DO NOTHING)
- same platform username linked by two different users (allowed)
"""

from __future__ import annotations

import asyncio
import uuid
from datetime import UTC, datetime

import pytest
import pytest_asyncio
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.integrations.service import AlreadyLinkedError, IntegrationService
from app.models.game import Game, SourceType
from app.models.integration_account import IntegrationAccount, Platform, SyncStatus
from app.models.integration_game import Colour, IntegrationGame, Result, TimeClass
from app.models.user import User


def _make_user(tag: str) -> User:
    return User(
        id=uuid.uuid4(),
        email=f"uniq-{tag}-{uuid.uuid4().hex[:10]}@example.com",
        password_hash="x",
        display_name=f"Uniq{tag}",
    )


@pytest_asyncio.fixture
async def user_a(db_session: AsyncSession) -> User:
    user = _make_user("A")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def user_b(db_session: AsyncSession) -> User:
    user = _make_user("B")
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


def _account_row(
    user_id: uuid.UUID,
    username: str,
    platform: str = "chess_com",
) -> IntegrationAccount:
    return IntegrationAccount(
        user_id=user_id,
        platform=platform,
        username=username.lower(),
        platform_user_id=f"pid_{username.lower()}",
        profile={"display_name": username},
        ratings={},
        sync_status=SyncStatus.IDLE,
        sync_error_code=None,
        imported_count=0,
        ownership_verified=False,
    )


async def _count_accounts(session: AsyncSession, user_id: uuid.UUID) -> int:
    result = await session.execute(
        select(func.count())
        .select_from(IntegrationAccount)
        .where(IntegrationAccount.user_id == user_id)
    )
    return int(result.scalar() or 0)


async def _seed_game(
    session: AsyncSession, user: User, username: str = "frank"
) -> tuple[IntegrationAccount, Game]:
    account = _account_row(user.id, username)
    session.add(account)
    await session.flush()

    game = Game(
        id=uuid.uuid4(),
        user_id=user.id,
        source_type=SourceType.UPLOAD,
        source_name=f"chess_com:{username}",
        players={"white": username, "black": "opal"},
        result="1-0",
        pgn_text='[Event "t"]\n1. e4 e5 *\n',
        user_color=None,
    )
    session.add(game)
    await session.flush()
    return account, game


def _ig_row(
    account_id: uuid.UUID,
    game_id: uuid.UUID,
    platform_game_id: str,
) -> IntegrationGame:
    return IntegrationGame(
        account_id=account_id,
        game_id=game_id,
        platform_game_id=platform_game_id,
        url="https://example.com/1",
        time_control="600+5",
        time_class=TimeClass.RAPID,
        rated=True,
        result=Result.WIN,
        colour=Colour.WHITE,
        opponent_name="opal",
        opponent_rating=1500,
        played_at=datetime.now(UTC),
    )


class TestAccountUniqueness:
    async def test_duplicate_connect_same_username_rejected(
        self, db_session: AsyncSession, user_a: User
    ) -> None:
        user_id = user_a.id
        db_session.add(_account_row(user_id, "alice"))
        await db_session.commit()

        with pytest.raises(IntegrityError):
            db_session.add(_account_row(user_id, "alice"))
            await db_session.flush()
        await db_session.rollback()

        assert await _count_accounts(db_session, user_id) == 1

    async def test_duplicate_connect_different_casing_rejected(
        self, db_session: AsyncSession, user_a: User
    ) -> None:
        user_id = user_a.id
        db_session.add(_account_row(user_id, "Alice"))
        await db_session.commit()

        with pytest.raises(IntegrityError):
            db_session.add(_account_row(user_id, "ALICE"))
            await db_session.flush()
        await db_session.rollback()

        assert await _count_accounts(db_session, user_id) == 1

    async def test_service_maps_integrity_error_to_already_linked(
        self, db_session: AsyncSession, user_a: User, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        """Race path: pre-check misses, flush hits unique index -> AlreadyLinkedError."""
        user_id = user_a.id
        service = IntegrationService(db_session)

        class _Profile:
            platform_user_id = "pid1"
            username = "carol"
            display_name = "Bob"
            country = None
            avatar_url = None
            title = None
            join_date = None
            last_online = None
            counts: dict = {}

        class _Ratings:
            ratings: dict = {}

        class _Client:
            async def get_profile(self, username: str):
                return _Profile()

            async def get_ratings(self, username: str):
                return _Ratings()

        monkeypatch.setattr(service, "_get_client", lambda platform: _Client())

        db_session.add(_account_row(user_id, "carol"))
        await db_session.commit()

        original_execute = db_session.execute

        async def _execute(statement, *args, **kwargs):
            sql = str(statement)
            # Only blank the pre-check SELECT (WHERE user_id + platform + lower(username));
            # leave the COUNT(*) query used for the 5-account limit alone.
            if (
                "integration_accounts" in sql
                and "SELECT" in sql.upper()
                and "lower" in sql
                and "count" not in sql.lower()
            ):
                class _Empty:
                    def scalar_one_or_none(self):
                        return None

                    def scalar(self):
                        return 0

                    def scalars(self):
                        return self

                    def all(self):
                        return []

                    def first(self):
                        return None

                return _Empty()
            return await original_execute(statement, *args, **kwargs)

        monkeypatch.setattr(db_session, "execute", _execute)

        with pytest.raises(AlreadyLinkedError, match="already linked"):
            await service.connect_account(user_id, "chess_com", "carol")

        await db_session.rollback()
        assert await _count_accounts(db_session, user_id) == 1

    async def test_concurrent_connects_exactly_one_succeeds(
        self, test_engine, user_a: User
    ) -> None:
        """Two concurrent sessions insert the same (user, platform, username)."""
        user_id = user_a.id
        maker = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)

        async def try_insert(tag: str) -> str:
            async with maker() as session:
                session.add(_account_row(user_id, "dave"))
                try:
                    await session.flush()
                    await session.commit()
                    return f"ok:{tag}"
                except IntegrityError:
                    await session.rollback()
                    return f"conflict:{tag}"

        results = await asyncio.gather(try_insert("a"), try_insert("b"))
        successes = [r for r in results if r.startswith("ok:")]
        conflicts = [r for r in results if r.startswith("conflict:")]
        assert len(successes) == 1, f"expected exactly one success, got {results}"
        assert len(conflicts) == 1, f"expected exactly one conflict, got {results}"

        async with maker() as session:
            count = await _count_accounts(session, user_id)
        assert count == 1

    async def test_same_username_two_users_allowed(
        self, db_session: AsyncSession, user_a: User, user_b: User
    ) -> None:
        id_a, id_b = user_a.id, user_b.id
        db_session.add(_account_row(id_a, "eve"))
        db_session.add(_account_row(id_b, "eve"))
        await db_session.flush()
        await db_session.commit()

        assert await _count_accounts(db_session, id_a) == 1
        assert await _count_accounts(db_session, id_b) == 1


class TestGameUniqueness:
    async def test_duplicate_platform_game_id_rejected(
        self, db_session: AsyncSession, user_a: User
    ) -> None:
        user_id = user_a.id
        account, game = await _seed_game(db_session, user_a)
        account_id = account.id
        db_session.add(_ig_row(account_id, game.id, "pg_1"))
        await db_session.flush()

        other_game = Game(
            id=uuid.uuid4(),
            user_id=user_id,
            source_type=SourceType.UPLOAD,
            source_name="chess_com:frank",
            players={"white": "frank", "black": "opal"},
            result="0-1",
            pgn_text='[Event "t2"]\n1. d4 d5 *\n',
            user_color=None,
        )
        db_session.add(other_game)
        await db_session.flush()

        with pytest.raises(IntegrityError):
            db_session.add(_ig_row(account_id, other_game.id, "pg_1"))
            await db_session.flush()
        await db_session.rollback()

    async def test_duplicate_game_id_rejected(
        self, db_session: AsyncSession, user_a: User
    ) -> None:
        user_id = user_a.id
        account, game = await _seed_game(db_session, user_a)
        account_id = account.id
        game_id = game.id
        db_session.add(_ig_row(account_id, game_id, "pg_a"))
        await db_session.flush()

        other = _account_row(user_id, "other_platform_user")
        other.platform = Platform.LICHESS
        db_session.add(other)
        await db_session.flush()

        with pytest.raises(IntegrityError):
            db_session.add(_ig_row(other.id, game_id, "pg_b"))
            await db_session.flush()
        await db_session.rollback()

    async def test_re_sync_counts_zero_duplicates(
        self, db_session: AsyncSession, user_a: User
    ) -> None:
        """ON CONFLICT DO NOTHING: re-importing same rows inserts nothing."""
        account, game = await _seed_game(db_session, user_a)
        account_id, game_id = account.id, game.id
        row = {
            "account_id": account_id,
            "game_id": game_id,
            "platform_game_id": "pg_resync",
            "url": "https://example.com/r",
            "time_control": "600+5",
            "time_class": TimeClass.RAPID,
            "rated": True,
            "result": Result.WIN,
            "colour": Colour.WHITE,
            "opponent_name": "opal",
            "opponent_rating": 1500,
            "played_at": datetime.now(UTC),
        }

        stmt = pg_insert(IntegrationGame).values(**row)
        r1 = await db_session.execute(
            stmt.on_conflict_do_nothing(index_elements=["account_id", "platform_game_id"])
        )
        assert r1.rowcount == 1

        stmt2 = pg_insert(IntegrationGame).values(**{**row, "game_id": uuid.uuid4()})
        r2 = await db_session.execute(
            stmt2.on_conflict_do_nothing(index_elements=["account_id", "platform_game_id"])
        )
        assert r2.rowcount == 0, "re-sync must not insert a duplicate row"

        count = await db_session.execute(
            select(func.count())
            .select_from(IntegrationGame)
            .where(IntegrationGame.account_id == account_id)
        )
        assert int(count.scalar() or 0) == 1
        await db_session.commit()
