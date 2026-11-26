from typing import Any, cast
from uuid import uuid4

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.integrations import get_integration_service
from app.integrations.client import (
    PlatformClient,
    PlatformProfile,
    PlatformRatings,
    PlatformUnavailable,
    RateLimited,
)
from app.integrations.service import IntegrationService
from app.main import app
from app.models.integration_account import IntegrationAccount, SyncStatus
from app.models.user import User


class FakePlatformClient:
    def __init__(self) -> None:
        self.error: Exception | None = None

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
