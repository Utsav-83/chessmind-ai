from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any, Literal, cast
from uuid import UUID, uuid4

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import false, func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

import app.integrations.service as integration_service_module
from app.api.v1.integrations import get_integration_service
from app.integrations.client import (
    PlatformClient,
    PlatformGame,
    PlatformProfile,
    PlatformRatings,
    PlatformUnavailable,
    RateLimited,
)
from app.integrations.service import IntegrationService
from app.main import app
from app.models.analysis_job import AnalysisJob, JobStatus, JobType
from app.models.integration_account import IntegrationAccount, SyncStatus
from app.models.integration_game import Colour, IntegrationGame, Result, TimeClass
from app.models.user import User
from app.services.game import GameService


class FakePlatformClient:
    def __init__(self) -> None:
        self.error: Exception | None = None
        self.games: list[PlatformGame] = []

    async def get_profile(self, username: str) -> PlatformProfile:
        if self.error:
            raise self.error
        return PlatformProfile(
            platform="chess_com",
            platform_user_id=f"platform-{username}",
            username=username,
            display_name=username,
            country=None,
            avatar_url=None,
            title=None,
            join_date=None,
            last_online=None,
            counts={"rated": 0, "total": 0},
        )

    async def get_ratings(self, username: str) -> PlatformRatings:
        return PlatformRatings(ratings={})

    async def iter_games(
        self,
        username: str,
        *,
        since: datetime | None = None,
        until: datetime | None = None,
        max_games: int = 500,
        time_class: Literal["bullet", "blitz", "rapid", "daily", "classical"] | None = None,
        rated: bool | None = None,
    ) -> AsyncIterator[PlatformGame]:
        if self.error:
            raise self.error
        for game in self.games:
            yield game


@pytest_asyncio.fixture
async def integration_api(
    client: AsyncClient,
    db_session: AsyncSession,
    fake_platform_client: FakePlatformClient,
) -> AsyncClient:
    def override_service() -> IntegrationService:
        return IntegrationService(
            db_session,
            client_factory=lambda _platform: cast(PlatformClient, fake_platform_client),
        )

    app.dependency_overrides[get_integration_service] = override_service
    return client


@pytest.fixture
def fake_platform_client() -> FakePlatformClient:
    return FakePlatformClient()


async def _connect(client: AsyncClient, username: str = "alice") -> dict:
    response = await client.post(
        "/api/v1/integrations/accounts",
        json={"platform": "chess_com", "username": username},
    )
    assert response.status_code == 201, response.text
    return cast(dict[str, Any], response.json())


def _platform_game(platform_game_id: str) -> PlatformGame:
    return PlatformGame(
        platform_game_id=platform_game_id,
        url=f"https://example.test/{platform_game_id}",
        time_control="600",
        time_class="blitz",
        rated=True,
        result="win",
        colour="white",
        opponent_name="opponent",
        opponent_rating=1500,
        played_at=datetime(2025, 1, 1, tzinfo=UTC),
        opening=None,
        eco=None,
        termination=None,
        pgn='[Event "Test"]\n[Result "*"]\n\n1. e4 e5 *',
    )


class TestIntegrationAccountRoutes:
    @pytest.mark.asyncio
    async def test_list_accounts(self, integration_api: AsyncClient, auth_token: str) -> None:
        await _connect(integration_api)
        response = await integration_api.get("/api/v1/integrations/accounts")
        assert response.status_code == 200
        assert len(response.json()["items"]) == 1
        assert response.json()["pagination"] == {"page": 1, "page_size": 20, "total": 1}

    @pytest.mark.asyncio
    async def test_connect_account(self, integration_api: AsyncClient, auth_token: str) -> None:
        account = await _connect(integration_api)
        assert account["platform"] == "chess_com"
        assert account["username"] == "alice"

    @pytest.mark.asyncio
    async def test_get_account(self, integration_api: AsyncClient, auth_token: str) -> None:
        account = await _connect(integration_api)
        response = await integration_api.get(
            f"/api/v1/integrations/accounts/{account['id']}"
        )
        assert response.status_code == 200
        assert response.json()["id"] == account["id"]

    @pytest.mark.asyncio
    async def test_list_imported_games(self, integration_api: AsyncClient, auth_token: str) -> None:
        account = await _connect(integration_api)
        response = await integration_api.get(
            f"/api/v1/integrations/accounts/{account['id']}/games",
            params={"page": 1, "page_size": 10, "sort": "played_at_asc"},
        )
        assert response.status_code == 200
        assert response.json() == {
            "items": [],
            "pagination": {"page": 1, "page_size": 10, "total": 0},
        }

    @pytest.mark.asyncio
    @pytest.mark.parametrize("delete_games", [False, True])
    async def test_unlink_account(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        delete_games: bool,
    ) -> None:
        account = await _connect(integration_api)
        response = await integration_api.delete(
            f"/api/v1/integrations/accounts/{account['id']}",
            params={"delete_games": delete_games},
        )
        assert response.status_code == 204
        assert response.content == b""

    @pytest.mark.asyncio
    async def test_routes_require_session(self, client: AsyncClient) -> None:
        response = await client.get("/api/v1/integrations/accounts")
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "UNAUTHENTICATED"

    @pytest.mark.asyncio
    async def test_other_users_account_returns_404(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
    ) -> None:
        other_user = User(
            email=f"other-{uuid4().hex}@example.com",
            password_hash="unused",
            display_name="Other",
        )
        db_session.add(other_user)
        await db_session.flush()
        other_account = IntegrationAccount(
            user_id=other_user.id,
            platform="chess_com",
            username="otheruser",
            platform_user_id="other-platform-id",
            profile={
                "display_name": "Other",
                "country": None,
                "avatar_url": None,
                "title": None,
                "join_date": None,
                "last_online": None,
                "counts": {},
            },
            ratings={},
            sync_status=SyncStatus.IDLE,
            imported_count=0,
            ownership_verified=False,
        )
        db_session.add(other_account)
        await db_session.flush()

        response = await integration_api.get(
            f"/api/v1/integrations/accounts/{other_account.id}"
        )
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"

    @pytest.mark.asyncio
    async def test_duplicate_account_returns_409(
        self, integration_api: AsyncClient, auth_token: str
    ) -> None:
        await _connect(integration_api)
        response = await integration_api.post(
            "/api/v1/integrations/accounts",
            json={"platform": "chess_com", "username": "alice"},
        )
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "ALREADY_LINKED"

    @pytest.mark.asyncio
    async def test_bad_username_returns_422_invalid_username(
        self, integration_api: AsyncClient, auth_token: str
    ) -> None:
        response = await integration_api.post(
            "/api/v1/integrations/accounts",
            json={"platform": "chess_com", "username": "bad username"},
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "INVALID_USERNAME"

    @pytest.mark.asyncio
    async def test_platform_user_not_found_returns_404(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        fake_platform_client: FakePlatformClient,
    ) -> None:
        from app.integrations.client import UserNotFound

        fake_platform_client.error = UserNotFound("alice")
        response = await integration_api.post(
            "/api/v1/integrations/accounts",
            json={"platform": "chess_com", "username": "alice"},
        )
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "USER_NOT_FOUND"

    @pytest.mark.asyncio
    async def test_rate_limited_returns_retry_after(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        fake_platform_client: FakePlatformClient,
    ) -> None:
        fake_platform_client.error = RateLimited(47)
        response = await integration_api.post(
            "/api/v1/integrations/accounts",
            json={"platform": "chess_com", "username": "alice"},
        )
        assert response.status_code == 429
        assert response.headers["Retry-After"] == "47"
        assert response.json()["error"]["code"] == "RATE_LIMITED"

    @pytest.mark.asyncio
    async def test_platform_unavailable_returns_502(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        fake_platform_client: FakePlatformClient,
    ) -> None:
        fake_platform_client.error = PlatformUnavailable("offline")
        response = await integration_api.post(
            "/api/v1/integrations/accounts",
            json={"platform": "chess_com", "username": "alice"},
        )
        assert response.status_code == 502
        assert response.json()["error"]["code"] == "PLATFORM_UNAVAILABLE"


class TestIntegrationSyncRoute:
    @pytest.mark.asyncio
    async def test_sync_queues_account_linked_job(
        self, integration_api: AsyncClient, auth_token: str
    ) -> None:
        account = await _connect(integration_api)
        response = await integration_api.post(
            f"/api/v1/integrations/accounts/{account['id']}/sync",
            json={"max_games": 25, "filters": {"time_class": "blitz", "rated": False}},
        )
        assert response.status_code == 202, response.text
        job = response.json()
        assert job["job_type"] == "integration_sync"
        assert job["status"] == "queued"
        assert job["progress"] == 0
        assert job["game_id"] is None
        assert job["integration_account_id"] == account["id"]
        assert job["settings_json"] == {
            "max_games": 25,
            "since": None,
            "until": None,
            "filters": {"time_class": "blitz", "rated": False},
        }

    @pytest.mark.asyncio
    async def test_sync_unknown_account_returns_404(
        self, integration_api: AsyncClient, auth_token: str
    ) -> None:
        response = await integration_api.post(
            f"/api/v1/integrations/accounts/{uuid4()}/sync", json={}
        )
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"

    @pytest.mark.asyncio
    async def test_sync_other_users_account_returns_404(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
    ) -> None:
        other = User(
            email=f"sync-other-{uuid4().hex}@example.com",
            password_hash="unused",
            display_name="Other",
        )
        db_session.add(other)
        await db_session.flush()
        account = IntegrationAccount(
            user_id=other.id,
            platform="chess_com",
            username="anotheruser",
            platform_user_id="other-platform-user",
            profile={"display_name": "Other", "counts": {}},
            ratings={},
            sync_status=SyncStatus.IDLE,
            imported_count=0,
            ownership_verified=False,
        )
        db_session.add(account)
        await db_session.flush()
        response = await integration_api.post(
            f"/api/v1/integrations/accounts/{account.id}/sync", json={}
        )
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "NOT_FOUND"

    @pytest.mark.asyncio
    @pytest.mark.parametrize("existing_status", [JobStatus.QUEUED, JobStatus.RUNNING])
    async def test_sync_already_active_returns_409(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
        existing_status: JobStatus,
    ) -> None:
        account = await _connect(integration_api)
        from sqlalchemy import select

        linked = (await db_session.execute(
            select(IntegrationAccount).where(IntegrationAccount.id == UUID(account["id"]))
        )).scalar_one()
        db_session.add(
            AnalysisJob(
                game_id=None,
                integration_account_id=linked.id,
                user_id=linked.user_id,
                job_type=JobType.INTEGRATION_SYNC,
                status=existing_status,
                settings_json={},
            )
        )
        await db_session.flush()

        response = await integration_api.post(
            f"/api/v1/integrations/accounts/{account['id']}/sync", json={}
        )
        assert response.status_code == 409
        assert response.json()["error"]["code"] == "SYNC_IN_PROGRESS"

    @pytest.mark.asyncio
    async def test_sync_invalid_range_returns_contract_error(
        self, integration_api: AsyncClient, auth_token: str
    ) -> None:
        account = await _connect(integration_api)
        response = await integration_api.post(
            f"/api/v1/integrations/accounts/{account['id']}/sync",
            json={"since": "2025-02-02T00:00:00Z", "until": "2025-02-01T00:00:00Z"},
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "INVALID_RANGE"

    @pytest.mark.asyncio
    async def test_sync_defaults_since_to_last_synced_at(
        self, integration_api: AsyncClient, auth_token: str, db_session: AsyncSession
    ) -> None:
        from sqlalchemy import select

        account_json = await _connect(integration_api)
        account = (await db_session.execute(
            select(IntegrationAccount).where(
                IntegrationAccount.id == UUID(account_json["id"])
            )
        )).scalar_one()
        account.last_synced_at = datetime(2025, 1, 2, tzinfo=UTC)
        await db_session.flush()
        response = await integration_api.post(
            f"/api/v1/integrations/accounts/{account.id}/sync", json={}
        )
        assert response.status_code == 202
        assert response.json()["settings_json"]["since"] == "2025-01-02T00:00:00+00:00"

    @pytest.mark.asyncio
    async def test_sync_job_is_pollable_through_analysis_jobs(
        self, integration_api: AsyncClient, auth_token: str
    ) -> None:
        account = await _connect(integration_api)
        queued = await integration_api.post(
            f"/api/v1/integrations/accounts/{account['id']}/sync", json={}
        )
        assert queued.status_code == 202
        poll = await integration_api.get(
            f"/api/v1/analysis-jobs/{queued.json()['id']}"
        )
        assert poll.status_code == 200
        assert poll.json()["job_type"] == "integration_sync"
        assert poll.json()["integration_account_id"] == account["id"]

    @pytest.mark.asyncio
    async def test_sync_requires_authentication(self, client: AsyncClient) -> None:
        response = await client.post(
            f"/api/v1/integrations/accounts/{uuid4()}/sync", json={}
        )
        assert response.status_code == 401

    @pytest.mark.asyncio
    async def test_worker_applies_filters_and_max_games(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
        fake_platform_client: FakePlatformClient,
    ) -> None:
        fake_platform_client.games = [
            PlatformGame(
                platform_game_id=f"match-{index}",
                url=f"https://example.test/{index}",
                time_control="600",
                time_class=cast(
                    Literal["bullet", "blitz", "rapid", "daily", "classical"],
                    time_class,
                ),
                rated=rated,
                result="win",
                colour="white",
                opponent_name=f"opponent-{index}",
                opponent_rating=1500,
                played_at=datetime(2025, 1, index + 1, tzinfo=UTC),
                opening=None,
                eco=None,
                termination=None,
                pgn='[Event "Test"]\n[Result "*"]\n\n1. e4 e5 *',
            )
            for index, (time_class, rated) in enumerate(
                [("bullet", True), ("blitz", False), ("blitz", True), ("blitz", True)]
            )
        ]
        account = await _connect(integration_api)
        response = await integration_api.post(
            f"/api/v1/integrations/accounts/{account['id']}/sync",
            json={"max_games": 1, "filters": {"time_class": "blitz", "rated": True}},
        )
        assert response.status_code == 202
        await IntegrationService(
            db_session,
            client_factory=lambda _platform: cast(PlatformClient, fake_platform_client),
        ).run_sync_job(UUID(response.json()["id"]))
        from sqlalchemy import select

        from app.models.integration_game import IntegrationGame

        imported = (await db_session.execute(
            select(IntegrationGame).where(
                IntegrationGame.account_id == UUID(account["id"])
            )
        )).scalars().all()
        assert len(imported) == 1
        assert imported[0].time_class.value == "blitz"
        assert imported[0].rated is True

    @pytest.mark.asyncio
    async def test_mapping_conflict_rolls_back_new_game_and_counts_duplicate(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
        fake_platform_client: FakePlatformClient,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        from app.models.audit_event import AuditEvent
        from app.models.game import Game

        account_json = await _connect(integration_api)
        account_id = UUID(account_json["id"])
        account = await db_session.get(IntegrationAccount, account_id)
        assert account is not None
        existing_game, _ = await GameService(db_session).upload_game(
            user_id=str(account.user_id),
            file_data=_platform_game("mapping-conflict").pgn.encode(),
        )
        existing_game.source_name = f"{account.platform}:{account.username}"
        db_session.add(
            IntegrationGame(
                account_id=account_id,
                game_id=existing_game.id,
                platform_game_id="mapping-conflict",
                url="https://example.test/mapping-conflict",
                time_control="600",
                time_class=TimeClass.BLITZ,
                rated=True,
                result=Result.WIN,
                colour=Colour.WHITE,
                opponent_name="opponent",
                opponent_rating=1500,
                played_at=datetime(2025, 1, 1, tzinfo=UTC),
            )
        )
        await db_session.commit()
        before_count = await db_session.scalar(
            select(func.count(Game.id)).where(Game.user_id == account.user_id)
        )
        fake_platform_client.games = [_platform_game("mapping-conflict")]

        queued = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_id}/sync", json={}
        )
        assert queued.status_code == 202

        original_select = integration_service_module.select

        def miss_existing_mapping(*entities: Any, **kwargs: Any) -> Any:
            statement = original_select(*entities, **kwargs)
            if len(entities) == 1 and entities[0] is IntegrationGame.id:
                return statement.where(false())
            return statement

        monkeypatch.setattr(integration_service_module, "select", miss_existing_mapping)
        service = IntegrationService(
            db_session,
            client_factory=lambda _platform: cast(PlatformClient, fake_platform_client),
        )
        await service.run_sync_job(UUID(queued.json()["id"]))

        after_count = await db_session.scalar(
            select(func.count(Game.id)).where(Game.user_id == account.user_id)
        )
        assert after_count == before_count
        event = (
            await db_session.execute(
                select(AuditEvent).where(
                    AuditEvent.entity_id == account_id,
                    AuditEvent.event_type == "account_synced",
                )
            )
        ).scalar_one()
        assert event.metadata_json["duplicates"] == 1

    @pytest.mark.asyncio
    async def test_midrun_database_failure_preserves_committed_import_and_count(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
        fake_platform_client: FakePlatformClient,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        from app.models.game import Game

        fake_platform_client.games = [
            _platform_game("first-import"),
            _platform_game("second-import"),
        ]
        account_json = await _connect(integration_api)
        account_id = UUID(account_json["id"])
        queued = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_id}/sync", json={}
        )
        assert queued.status_code == 202

        original_insert = integration_service_module.pg_insert
        insert_count = 0

        def fail_second_mapping(model: Any) -> Any:
            nonlocal insert_count
            insert_count += 1
            if insert_count == 2:
                raise DBAPIError(
                    "insert integration mapping", {}, RuntimeError("simulated DB failure")
                )
            return original_insert(model)

        monkeypatch.setattr(integration_service_module, "pg_insert", fail_second_mapping)
        service = IntegrationService(
            db_session,
            client_factory=lambda _platform: cast(PlatformClient, fake_platform_client),
        )
        with pytest.raises(DBAPIError):
            await service.run_sync_job(UUID(queued.json()["id"]))

        job = await db_session.get(AnalysisJob, UUID(queued.json()["id"]))
        account = await db_session.get(IntegrationAccount, account_id)
        assert job is not None and job.status == JobStatus.FAILED
        assert account is not None and account.sync_status == SyncStatus.FAILED
        assert account.sync_error_code is not None
        assert account.sync_error_code.value == "internal"
        assert account.imported_count == 1
        mappings = (
            await db_session.execute(
                select(IntegrationGame).where(IntegrationGame.account_id == account_id)
            )
        ).scalars().all()
        assert [mapping.platform_game_id for mapping in mappings] == ["first-import"]
        imported_game = await db_session.get(Game, mappings[0].game_id)
        assert imported_game is not None

        next_sync = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_id}/sync", json={}
        )
        assert next_sync.status_code == 202, next_sync.text
        assert (await db_session.execute(text("SELECT 1"))).scalar_one() == 1

    @pytest.mark.asyncio
    async def test_NFR_02_mapping_failure_rolls_back_and_retry_deduplicates(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
        fake_platform_client: FakePlatformClient,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        from app.models.game import Game

        fake_platform_client.games = [_platform_game("retry-after-mapping-failure")]
        account_json = await _connect(integration_api)
        account_id = UUID(account_json["id"])
        account = await db_session.get(IntegrationAccount, account_id)
        assert account is not None
        user_id = account.user_id
        games_before = await db_session.scalar(
            select(func.count(Game.id)).where(Game.user_id == user_id)
        )

        first_sync = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_id}/sync", json={}
        )
        assert first_sync.status_code == 202, first_sync.text
        original_insert = integration_service_module.pg_insert

        def fail_mapping_insert(model: Any) -> Any:
            raise DBAPIError(
                "insert integration mapping", {}, RuntimeError("simulated mapping failure")
            )

        monkeypatch.setattr(integration_service_module, "pg_insert", fail_mapping_insert)
        service = IntegrationService(
            db_session,
            client_factory=lambda _platform: cast(PlatformClient, fake_platform_client),
        )
        with pytest.raises(DBAPIError):
            await service.run_sync_job(UUID(first_sync.json()["id"]))

        games_after_failure = await db_session.scalar(
            select(func.count(Game.id)).where(Game.user_id == user_id)
        )
        orphans = await db_session.scalar(
            select(func.count(Game.id)).where(
                Game.user_id == user_id,
                Game.source_name == "chess_com:alice",
            )
        )
        assert games_after_failure == games_before
        assert orphans == 0

        monkeypatch.setattr(integration_service_module, "pg_insert", original_insert)
        retry = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_id}/sync", json={}
        )
        assert retry.status_code == 202, retry.text
        await service.run_sync_job(UUID(retry.json()["id"]))

        first_success_count = await db_session.scalar(
            select(func.count(Game.id)).where(Game.user_id == user_id)
        )
        mappings = (
            await db_session.execute(
                select(IntegrationGame).where(
                    IntegrationGame.account_id == account_id,
                    IntegrationGame.platform_game_id == "retry-after-mapping-failure",
                )
            )
        ).scalars().all()
        assert first_success_count == games_before + 1
        assert len(mappings) == 1
        assert await db_session.get(Game, mappings[0].game_id) is not None

        duplicate_retry = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_id}/sync", json={}
        )
        assert duplicate_retry.status_code == 202, duplicate_retry.text
        await service.run_sync_job(UUID(duplicate_retry.json()["id"]))

        games_after_duplicate = await db_session.scalar(
            select(func.count(Game.id)).where(Game.user_id == user_id)
        )
        mappings_after_duplicate = (
            await db_session.execute(
                select(IntegrationGame).where(
                    IntegrationGame.account_id == account_id,
                    IntegrationGame.platform_game_id == "retry-after-mapping-failure",
                )
            )
        ).scalars().all()
        assert games_after_duplicate == first_success_count
        assert len(mappings_after_duplicate) == 1

    @pytest.mark.asyncio
    async def test_unlink_with_delete_games_removes_imported_games(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
        fake_platform_client: FakePlatformClient,
    ) -> None:
        from app.models.game import Game

        fake_platform_client.games = [_platform_game("unlink-cleanup")]
        account_json = await _connect(integration_api)
        account_id = UUID(account_json["id"])
        queued = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_id}/sync", json={}
        )
        assert queued.status_code == 202
        await IntegrationService(
            db_session,
            client_factory=lambda _platform: cast(PlatformClient, fake_platform_client),
        ).run_sync_job(UUID(queued.json()["id"]))

        imported_game_ids = list(
            (
                await db_session.execute(
                    select(IntegrationGame.game_id).where(
                        IntegrationGame.account_id == account_id
                    )
                )
            ).scalars().all()
        )
        assert imported_game_ids

        deleted = await integration_api.delete(
            f"/api/v1/integrations/accounts/{account_id}", params={"delete_games": True}
        )
        assert deleted.status_code == 204
        assert await db_session.get(IntegrationAccount, account_id) is None
        assert not (
            await db_session.execute(
                select(IntegrationGame).where(IntegrationGame.account_id == account_id)
            )
        ).scalars().all()
        remaining_games = (
            await db_session.execute(select(Game.id).where(Game.id.in_(imported_game_ids)))
        ).scalars().all()
        assert not remaining_games

    @pytest.mark.asyncio
    async def test_worker_records_rate_limit_and_fails_job(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
        fake_platform_client: FakePlatformClient,
    ) -> None:
        account_json = await _connect(integration_api)
        queued = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_json['id']}/sync", json={}
        )
        assert queued.status_code == 202
        fake_platform_client.error = RateLimited(31)
        service = IntegrationService(
            db_session,
            client_factory=lambda _platform: cast(PlatformClient, fake_platform_client),
        )
        with pytest.raises(RateLimited):
            await service.run_sync_job(UUID(queued.json()["id"]))

        from sqlalchemy import select
        job = (await db_session.execute(
            select(AnalysisJob).where(AnalysisJob.id == UUID(queued.json()["id"]))
        )).scalar_one()
        account = (await db_session.execute(
            select(IntegrationAccount).where(
                IntegrationAccount.id == UUID(account_json["id"])
            )
        )).scalar_one()
        assert job.status == JobStatus.FAILED
        assert account.sync_status == SyncStatus.FAILED
        assert account.sync_error_code is not None
        assert account.sync_error_code.value == "rate_limited"

    @pytest.mark.asyncio
    async def test_worker_rolls_back_database_error_before_recording_failure(
        self,
        integration_api: AsyncClient,
        auth_token: str,
        db_session: AsyncSession,
        fake_platform_client: FakePlatformClient,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        fake_platform_client.games = [
            PlatformGame(
                platform_game_id="invalid-enum-game",
                url="https://example.test/invalid-enum-game",
                time_control="600",
                time_class="blitz",
                rated=True,
                result="win",
                colour="white",
                opponent_name="opponent",
                opponent_rating=1500,
                played_at=datetime(2025, 1, 1, tzinfo=UTC),
                opening=None,
                eco=None,
                termination=None,
                pgn='[Event "Test"]\n[Result "*"]\n\n1. e4 e5 *',
            )
        ]
        account_json = await _connect(integration_api)
        queued = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_json['id']}/sync", json={}
        )
        assert queued.status_code == 202
        monkeypatch.setattr(
            integration_service_module, "IGTimeClass", lambda _value: "variant"
        )
        service = IntegrationService(
            db_session,
            client_factory=lambda _platform: cast(PlatformClient, fake_platform_client),
        )

        with pytest.raises(DBAPIError):
            await service.run_sync_job(UUID(queued.json()["id"]))

        job = (await db_session.execute(
            select(AnalysisJob).where(AnalysisJob.id == UUID(queued.json()["id"]))
        )).scalar_one()
        account = (await db_session.execute(
            select(IntegrationAccount).where(
                IntegrationAccount.id == UUID(account_json["id"])
            )
        )).scalar_one()
        assert job.status == JobStatus.FAILED
        assert account.sync_status == SyncStatus.FAILED
        assert account.sync_error_code is not None
        assert account.sync_error_code.value == "internal"

        next_sync = await integration_api.post(
            f"/api/v1/integrations/accounts/{account_json['id']}/sync", json={}
        )
        assert next_sync.status_code == 202, next_sync.text
        result = await db_session.execute(text("SELECT 1"))
        assert result.scalar_one() == 1
