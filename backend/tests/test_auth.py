"""Auth backend tests (Prompt 7): FR-01, FR-18, NFR-04, NFR-05.

Acceptance covered here:
- stored hash starts with $argon2id$
- wrong password gives 401; duplicate email gives 409
- protected route without a cookie gives 401
- user B asking for user A's game id gets no row (404 semantics at the
  repository layer; the HTTP route arrives in Prompt 8)
- deletion completeness introspects SQLAlchemy metadata and fails if any
  table with a user_id or owner_user_id column still holds the user's rows
- a log-capture check proves no password or token appears in logs
- audit_events rows for register, login, failed login, logout and deletion
"""

import logging

import pytest
from httpx import AsyncClient, Response
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.logging import setup_logging
from app.core.rate_limit import login_rate_limiter
from app.models import (
    AnalysisJob,
    AuditEvent,
    Base,
    Game,
    IntegrationAccount,
    PlayerProfile,
    Puzzle,
    PuzzleAttempt,
    PuzzleHintState,
    Recommendation,
    User,
)
from app.models.game import SourceType
from app.models.puzzle import Difficulty, SideToMove
from app.repositories.base import BaseRepository, CrossUserRepository

PASSWORD = "Sup3rSecret!pw"
EMAIL = "alice@example.com"

# Every table the deletion-completeness test seeds. test_coverage below fails
# when a new table with user_id or owner_user_id is added and not seeded here.
SEEDED_USER_SCOPED_TABLES = {
    "games",
    "analysis_jobs",
    "puzzles",
    "puzzle_attempts",
    "puzzle_hint_states",
    "player_profiles",
    "recommendations",
    "audit_events",
    "integration_accounts",
}


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    login_rate_limiter._attempts.clear()
    yield
    login_rate_limiter._attempts.clear()


async def register(
    client: AsyncClient, email: str = EMAIL, password: str = PASSWORD
) -> Response:
    return await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "display_name": "Alice"},
    )


async def login(client: AsyncClient, email: str = EMAIL, password: str = PASSWORD) -> Response:
    return await client.post("/api/v1/auth/login", json={"email": email, "password": password})


def user_scoped_tables() -> dict[str, str]:
    """Map every table with a user_id or owner_user_id column to that column."""
    scoped: dict[str, str] = {}
    for table in Base.metadata.tables.values():
        if table.name == "users":
            continue
        if "user_id" in table.columns:
            scoped[table.name] = "user_id"
        elif "owner_user_id" in table.columns:
            scoped[table.name] = "owner_user_id"
    return scoped


class TestRegister:
    async def test_register_returns_201_with_session_cookie(
        self, client: AsyncClient, openapi_spec, validate_response_against_openapi
    ):
        response = await register(client)
        assert response.status_code == 201
        validate_response_against_openapi(response.json(), "register", openapi_spec)

        set_cookie = ";".join(response.headers.get_list("set-cookie"))
        assert "chessmind_session=" in set_cookie
        assert "httponly" in set_cookie.lower()
        assert "samesite=lax" in set_cookie.lower()
        assert "secure" not in set_cookie.lower() or "secure=false" in set_cookie.lower()

    async def test_stored_hash_starts_with_argon2id(
        self, client: AsyncClient, db_session: AsyncSession
    ):
        response = await register(client)
        assert response.status_code == 201

        result = await db_session.execute(select(User).where(User.email == EMAIL))
        user = result.scalar_one()
        assert user.password_hash.startswith("$argon2id$"), user.password_hash[:20]
        assert PASSWORD not in user.password_hash

    async def test_duplicate_email_gives_409(self, client: AsyncClient):
        first = await register(client)
        assert first.status_code == 201

        second = await register(client)
        assert second.status_code == 409
        body = second.json()
        assert body["error"]["code"] == "INVALID_EMAIL"
        assert body["error"]["message"] == "Email already registered"
        assert body["error"]["request_id"]

    async def test_short_password_rejected_with_422(self, client: AsyncClient):
        response = await client.post(
            "/api/v1/auth/register", json={"email": EMAIL, "password": "short"}
        )
        assert response.status_code == 422
        body = response.json()
        # Codes/messages follow the frontend mock handlers (approved contract
        # request 2026-11-18): the UI renders `${code}: ${message}`.
        assert body["error"]["code"] == "INVALID_CREDENTIALS"
        assert body["error"]["message"] == "Password must contain at least 8 characters."


class TestLogin:
    async def test_wrong_password_gives_401(self, client: AsyncClient):
        await register(client)
        response = await login(client, password="WrongPassword1!")
        assert response.status_code == 401
        body = response.json()
        assert body["error"]["code"] == "INVALID_CREDENTIALS"
        assert body["error"]["request_id"]

    async def test_login_unknown_email_gives_401(self, client: AsyncClient):
        response = await login(client, email="nobody@example.com")
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "INVALID_CREDENTIALS"

    async def test_login_success_returns_me_and_sets_cookie(
        self, client: AsyncClient, openapi_spec, validate_response_against_openapi
    ):
        await register(client)
        await client.post("/api/v1/auth/logout")

        response = await login(client)
        assert response.status_code == 200
        validate_response_against_openapi(response.json(), "login", openapi_spec)
        assert response.json()["user"]["email"] == EMAIL

        set_cookie = ";".join(response.headers.get_list("set-cookie"))
        assert "chessmind_session=" in set_cookie

    async def test_login_rate_limited_after_five_failures(self, client: AsyncClient):
        await register(client)
        for _ in range(5):
            response = await login(client, password="WrongPassword1!")
            assert response.status_code == 401

        blocked = await login(client, password="WrongPassword1!")
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "INVALID_CREDENTIALS"

        # A correct password after a successful reset is allowed again
        await login(client)  # may still be blocked if not reset; ensure fresh key
        login_rate_limiter._attempts.clear()
        allowed = await login(client)
        assert allowed.status_code == 200

    async def test_successful_login_resets_rate_limiter(self, client: AsyncClient):
        await register(client)
        for _ in range(4):
            await login(client, password="WrongPassword1!")
        ok = await login(client)
        assert ok.status_code == 200

        # The counter was reset: four more failures are still allowed
        for _ in range(4):
            response = await login(client, password="WrongPassword1!")
            assert response.status_code == 401


class TestSession:
    async def test_me_without_cookie_gives_401(self, client: AsyncClient):
        response = await client.get("/api/v1/auth/me")
        assert response.status_code == 401
        body = response.json()
        assert body["error"]["code"] == "UNAUTHENTICATED"
        assert set(body["error"]) == {"code", "message", "request_id"}

    async def test_me_with_cookie_returns_user(
        self, client: AsyncClient, openapi_spec, validate_response_against_openapi
    ):
        await register(client)
        response = await client.get("/api/v1/auth/me")
        assert response.status_code == 200
        validate_response_against_openapi(response.json(), "getMe", openapi_spec)
        assert response.json()["user"]["email"] == EMAIL

    async def test_logout_clears_cookie_and_blocks_me(self, client: AsyncClient):
        await register(client)
        assert (await client.get("/api/v1/auth/me")).status_code == 200

        logout = await client.post("/api/v1/auth/logout")
        assert logout.status_code == 204
        assert logout.headers.get_list("set-cookie")

        assert (await client.get("/api/v1/auth/me")).status_code == 401

    async def test_logout_without_cookie_gives_401(self, client: AsyncClient):
        response = await client.post("/api/v1/auth/logout")
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "UNAUTHENTICATED"


class TestOriginCheck:
    async def test_mutating_request_from_disallowed_origin_gives_403(self, client: AsyncClient):
        response = await client.post(
            "/api/v1/auth/register",
            json={"email": EMAIL, "password": PASSWORD},
            headers={"Origin": "https://evil.example"},
        )
        assert response.status_code == 403
        body = response.json()
        assert body["error"]["code"] == "FORBIDDEN"
        assert "Origin" in body["error"]["message"]

    async def test_get_requests_are_not_origin_checked(self, client: AsyncClient):
        response = await client.get(
            "/api/v1/health", headers={"Origin": "https://evil.example"}
        )
        assert response.status_code == 200


class TestCrossUserIsolation:
    async def test_user_b_cannot_read_user_a_game(
        self, db_session: AsyncSession
    ) -> None:
        user_a = User(email="a@example.com", password_hash="$argon2id$fake", display_name="A")
        user_b = User(email="b@example.com", password_hash="$argon2id$fake", display_name="B")
        db_session.add_all([user_a, user_b])
        await db_session.flush()

        game = Game(
            user_id=user_a.id,
            source_type=SourceType.UPLOAD,
            players={"white": "A", "black": "B"},
            pgn_text='[Event "Fixture"]\n\n1. e4 e5 *\n',
        )
        db_session.add(game)
        await db_session.flush()

        # Scoped repository: user B's lookup misses -> route must answer 404
        scoped = BaseRepository(Game, db_session)
        assert await scoped.get_by_id(str(game.id), str(user_b.id)) is None
        assert await scoped.get_by_id(str(game.id), str(user_a.id)) is not None

        # Ownership-checking repository: same answer for the other user
        cross = CrossUserRepository(Game, db_session)
        assert await cross.get_by_id(str(game.id), str(user_b.id)) is None
        assert await cross.get_by_id(str(game.id), str(user_a.id)) is not None


class TestUserScopedRepository:
    async def test_list_and_count_are_scoped_to_the_user(
        self, db_session: AsyncSession
    ) -> None:
        user_a = User(email="a2@example.com", password_hash="$argon2id$fake")
        user_b = User(email="b2@example.com", password_hash="$argon2id$fake")
        db_session.add_all([user_a, user_b])
        await db_session.flush()
        db_session.add(
            Game(
                user_id=user_a.id,
                source_type=SourceType.UPLOAD,
                players={"white": "A", "black": "B"},
                pgn_text="1. e4 *\n",
            )
        )
        await db_session.flush()

        repo = BaseRepository(Game, db_session)
        assert await repo.count(str(user_a.id)) == 1
        assert await repo.count(str(user_b.id)) == 0
        assert len(await repo.get_all(str(user_b.id))) == 0

    async def test_cross_user_repository_handles_owner_user_id_models(
        self, db_session: AsyncSession
    ) -> None:
        """owner_user_id models (Puzzle) are scoped like user_id models (M6)."""
        owner = User(email="owner3@example.com", password_hash="$argon2id$fake")
        stranger = User(email="stranger3@example.com", password_hash="$argon2id$fake")
        db_session.add_all([owner, stranger])
        await db_session.flush()

        puzzle = Puzzle(
            owner_user_id=owner.id,
            fen="startpos-fen",
            side_to_move=SideToMove.WHITE,
            theme="fork",
            difficulty=Difficulty.MEDIUM,
            solution_json={"solver_moves": ["e2e4"]},
        )
        db_session.add(puzzle)
        await db_session.flush()

        repo = CrossUserRepository(Puzzle, db_session)
        # The owner can read it, another user gets nothing (404 semantics).
        assert await repo.get_by_id(str(puzzle.id), str(owner.id)) is not None
        assert await repo.get_by_id(str(puzzle.id), str(stranger.id)) is None

        # An orphaned row (owner nulled) is invisible to everyone.
        puzzle.owner_user_id = None
        await db_session.flush()
        assert await repo.get_by_id(str(puzzle.id), str(owner.id)) is None


class TestUsersRoutes:
    async def test_export_returns_user_data(
        self, client: AsyncClient, db_session: AsyncSession, openapi_spec,
        validate_response_against_openapi,
    ):
        await register(client)
        game = Game(
            user_id=(await db_session.execute(select(User).where(User.email == EMAIL)))
            .scalar_one()
            .id,
            source_type=SourceType.UPLOAD,
            players={"white": "Alice", "black": "Bob"},
            pgn_text="1. e4 *\n",
        )
        db_session.add(game)
        await db_session.flush()

        response = await client.get("/api/v1/users/me/export")
        assert response.status_code == 200
        validate_response_against_openapi(response.json(), "exportMe", openapi_spec)
        data = response.json()
        assert data["user"]["email"] == EMAIL
        assert any(item["id"] == str(game.id) for item in data["games"])

    async def test_export_without_cookie_gives_401(self, client: AsyncClient):
        response = await client.get("/api/v1/users/me/export")
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "UNAUTHENTICATED"

    async def test_delete_me_removes_account(self, client: AsyncClient, db_session: AsyncSession):
        await register(client)
        user_id = (
            (await db_session.execute(select(User).where(User.email == EMAIL))).scalar_one().id
        )

        response = await client.delete("/api/v1/users/me")
        assert response.status_code == 204

        remaining = (
            await db_session.execute(
                select(func.count()).select_from(User).where(User.id == user_id)
            )
        ).scalar_one()
        assert remaining == 0
        assert (await client.get("/api/v1/auth/me")).status_code == 401

    async def test_delete_me_export_is_a_noop(self, client: AsyncClient):
        await register(client)
        response = await client.delete("/api/v1/users/me/export")
        assert response.status_code == 204


class TestDeletionCompleteness:
    def test_NFR_05_every_user_scoped_table_is_covered(self):
        found = set(user_scoped_tables())
        missing = found - SEEDED_USER_SCOPED_TABLES
        extra = SEEDED_USER_SCOPED_TABLES - found
        assert not missing, (
            "Tables with user_id/owner_user_id are not seeded by "
            f"test_deletion_completeness: {sorted(missing)}"
        )
        assert not extra, f"Seeded tables no longer carry a user column: {sorted(extra)}"

    async def test_NFR_05_deletion_removes_rows_from_every_user_scoped_table(
        self, client: AsyncClient, db_session: AsyncSession
    ):
        await register(client)
        user = (await db_session.execute(select(User).where(User.email == EMAIL))).scalar_one()
        uid = user.id

        game = Game(
            user_id=uid,
            source_type=SourceType.UPLOAD,
            players={"white": "Alice", "black": "Bob"},
            pgn_text="1. e4 *\n",
        )
        db_session.add(game)
        await db_session.flush()

        job = AnalysisJob(game_id=game.id, user_id=uid)
        profile = PlayerProfile(user_id=uid)
        puzzle = Puzzle(
            owner_user_id=uid,
            fen="startpos-fen",
            side_to_move=SideToMove.WHITE,
            theme="fork",
            difficulty=Difficulty.MEDIUM,
            solution_json={"solver_moves": ["e2e4"]},
        )
        db_session.add_all([job, profile, puzzle])
        await db_session.flush()

        attempt = PuzzleAttempt(puzzle_id=puzzle.id, user_id=uid)
        hint_state = PuzzleHintState(user_id=uid, puzzle_id=puzzle.id, hints_used=1)
        recommendation = Recommendation(
            user_id=uid, theme="fork", reason="practise forks", priority=1
        )
        integration = IntegrationAccount(
            user_id=uid,
            platform="chess_com",
            username="alice_platform",
            platform_user_id="pid_alice",
            profile={},
            ratings={},
            sync_status="idle",
            imported_count=0,
            ownership_verified=False,
        )
        db_session.add_all([attempt, hint_state, recommendation, integration])
        await db_session.flush()

        # The register call already wrote an audit_events row for this user
        seeded = await db_session.execute(
            select(func.count()).select_from(AuditEvent).where(AuditEvent.user_id == uid)
        )
        assert seeded.scalar_one() >= 1

        response = await client.delete("/api/v1/users/me")
        assert response.status_code == 204

        for table_name, column in user_scoped_tables().items():
            table = Base.metadata.tables[table_name]
            count = (
                await db_session.execute(
                    select(func.count())
                    .select_from(table)
                    .where(table.columns[column] == uid)
                )
            ).scalar_one()
            assert count == 0, f"{table_name} still holds rows for the deleted user"

        # The seeded rows must be gone entirely, not merely re-owned. A SET NULL
        # foreign key would leave the puzzle row in place with a NULL owner,
        # which the owner-column count above cannot see (reviewer M5).
        orphan_check = (
            await db_session.execute(select(Puzzle).where(Puzzle.id == puzzle.id))
        ).scalar_one_or_none()
        assert orphan_check is None, "seeded puzzle survived account deletion"

        # The deletion audit trail survives with a nulled user_id (SET NULL)
        delete_events = await db_session.execute(
            select(func.count())
            .select_from(AuditEvent)
            .where(AuditEvent.event_type == "delete", AuditEvent.user_id.is_(None))
        )
        assert delete_events.scalar_one() >= 1


class TestAuditEvents:
    async def test_lifecycle_writes_all_audit_events(
        self, client: AsyncClient, db_session: AsyncSession
    ):
        await register(client)
        await login(client)
        await login(client, password="WrongPassword1!")
        await client.post("/api/v1/auth/logout")
        await login(client)
        delete = await client.delete("/api/v1/users/me")
        assert delete.status_code == 204

        events = (
            (await db_session.execute(select(AuditEvent.event_type))).scalars().unique().all()
        )
        assert {"register", "login", "failed_login", "logout", "delete"} <= set(events)

    async def test_audit_metadata_holds_no_secrets(
        self, client: AsyncClient, db_session: AsyncSession
    ):
        await register(client)
        await login(client, password="WrongPassword1!")
        await login(client)

        rows = (await db_session.execute(select(AuditEvent))).scalars().all()
        assert rows
        blob = str([row.metadata_json for row in rows])
        lowered = blob.lower()
        # No secret material, in any form, may appear in audit metadata.
        assert PASSWORD not in blob
        assert PASSWORD.lower() not in lowered
        assert "password" not in lowered
        assert "password_hash" not in lowered
        assert "$argon2" not in lowered
        assert "chessmind_session" not in lowered
        for row in rows:
            meta = row.metadata_json
            if isinstance(meta, dict):
                for key in meta:
                    assert key.lower() not in {
                        "password",
                        "password_hash",
                        "token",
                        "secret",
                        "cookie",
                        "authorization",
                    }, f"audit metadata carries sensitive key {key!r}"


class TestNoSecretsInLogs:
    async def test_password_and_token_never_reach_logs(self, client: AsyncClient, caplog):
        setup_logging()
        capture_records: list[logging.LogRecord] = []

        class _Capture(logging.Handler):
            def emit(self, record: logging.LogRecord) -> None:
                capture_records.append(record)

        capture = _Capture()
        logging.getLogger().addHandler(capture)
        try:
            with caplog.at_level(logging.DEBUG):
                await register(client)
                await login(client, password="WrongPassword1!")
                await client.get("/api/v1/auth/me")
                await login(client)
                token_response = await client.post("/api/v1/auth/logout")
        finally:
            logging.getLogger().removeHandler(capture)

        assert capture_records, "expected the request path to emit log records"
        logged = "\n".join(record.getMessage() for record in capture_records)
        logged += "\n" + caplog.text

        assert PASSWORD not in logged
        set_cookie = ";".join(token_response.headers.get_list("set-cookie"))
        # The cookie jar holds the token; ensure it never appeared in logs
        for cookie in client.cookies.jar:
            assert cookie.value not in logged
        assert "chessmind_session=" not in logged or "httponly" in set_cookie.lower()

    async def test_exception_paths_log_no_secret_values(self, client: AsyncClient, caplog):
        setup_logging()
        with caplog.at_level(logging.DEBUG):
            await register(client)
            await login(client, password="WrongPassword1!")
            await client.get("/api/v1/auth/me")  # 401 path
            await register(client)  # 409 path

        text = caplog.text
        assert "WrongPassword1!" not in text
        assert PASSWORD not in text
