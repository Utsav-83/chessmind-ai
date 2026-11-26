from collections.abc import AsyncIterator
from datetime import UTC, datetime
from typing import Any, Literal, cast
from uuid import UUID, uuid4

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy import select, text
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
from app.models.user import User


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
