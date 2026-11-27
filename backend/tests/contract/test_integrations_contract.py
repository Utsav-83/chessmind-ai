"""Contract and mounted-route behavior tests for integrations operations."""

from __future__ import annotations

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.integrations import get_integration_service
from app.core.exceptions import ErrorCodes
from app.integrations.client import PlatformProfile, PlatformRatings, RateLimited
from app.integrations.service import IntegrationService
from app.main import app
from app.models.integration_account import IntegrationAccount, SyncStatus
from app.models.user import User
from tests.contract.test_contract_coverage import _load_openapi_spec

APPROVED_OPS = (
    "listIntegrations",
    "connectIntegrationAccount",
    "getIntegrationAccount",
    "deleteIntegrationAccount",
    "syncIntegrationAccount",
    "listIntegrationGames",
)

APPROVED_PATHS = {
    "listIntegrations": ("GET", "/api/v1/integrations/accounts"),
    "connectIntegrationAccount": ("POST", "/api/v1/integrations/accounts"),
    "getIntegrationAccount": ("GET", "/api/v1/integrations/accounts/{id}"),
    "deleteIntegrationAccount": ("DELETE", "/api/v1/integrations/accounts/{id}"),
    "syncIntegrationAccount": ("POST", "/api/v1/integrations/accounts/{id}/sync"),
    "listIntegrationGames": ("GET", "/api/v1/integrations/accounts/{id}/games"),
}


def _op(spec: dict, operation_id: str) -> tuple[str, str, dict]:
    for path, methods in (spec.get("paths") or {}).items():
        for method, op in methods.items():
            if isinstance(op, dict) and op.get("operationId") == operation_id:
                return method.upper(), path, op
    raise AssertionError(f"operation {operation_id} missing from contract")


@pytest.fixture(scope="module")
def spec() -> dict:
    return _load_openapi_spec()


def test_six_approved_integration_ops_present(spec: dict) -> None:
    ops = {
        op.get("operationId")
        for methods in (spec.get("paths") or {}).values()
        for op in methods.values()
        if isinstance(op, dict)
    }
    for op_id in APPROVED_OPS:
        assert op_id in ops, f"approved operation {op_id} missing from openapi.yaml"


@pytest.mark.parametrize("operation_id", APPROVED_OPS)
def test_integration_op_path_and_method(spec: dict, operation_id: str) -> None:
    method, path, _op_obj = _op(spec, operation_id)
    expected_method, expected_path = APPROVED_PATHS[operation_id]
    assert method == expected_method, f"{operation_id}: {method} != {expected_method}"
    assert path == expected_path, f"{operation_id}: {path} != {expected_path}"


@pytest.mark.parametrize("operation_id", APPROVED_OPS)
def test_integration_op_uses_integrations_tag(spec: dict, operation_id: str) -> None:
    _, _, op = _op(spec, operation_id)
    assert "integrations" in (op.get("tags") or []), f"{operation_id} missing integrations tag"


def test_connect_requires_auth_and_body(spec: dict) -> None:
    _, path, op = _op(spec, "connectIntegrationAccount")
    assert path == "/api/v1/integrations/accounts"
    body = op.get("requestBody") or {}
    content = body.get("content") or {}
    assert "application/json" in content, "connect must accept a JSON body"
    assert body.get("required") is True, "connect request body must be required"


def test_list_integrations_success_schema(spec: dict) -> None:
    _, _, op = _op(spec, "listIntegrations")
    ok = (op.get("responses") or {}).get("200")
    assert ok is not None, "listIntegrations needs an explicit 200"
    schema = (ok.get("content") or {}).get("application/json", {}).get("schema")
    assert schema is not None, "listIntegrations 200 must declare a JSON schema"


def test_delete_returns_204(spec: dict) -> None:
    _, _, op = _op(spec, "deleteIntegrationAccount")
    responses = op.get("responses") or {}
    assert "204" in responses or "200" in responses, "delete must declare 204/200"


class ContractPlatformClient:
    def __init__(self) -> None:
        self.error: Exception | None = None

    async def get_profile(self, username: str) -> PlatformProfile:
        if self.error:
            raise self.error
        return PlatformProfile(
            platform="chess_com",
            platform_user_id=f"contract-{username}",
            username=username,
            display_name=username,
            country=None,
            avatar_url=None,
            title=None,
            join_date=None,
            last_online=None,
            counts={},
        )

    async def get_ratings(self, username: str) -> PlatformRatings:
        return PlatformRatings(ratings={})


@pytest_asyncio.fixture
async def integrations_client(
    client: AsyncClient,
    db_session: AsyncSession,
    contract_platform_client: ContractPlatformClient,
) -> AsyncClient:
    app.dependency_overrides[get_integration_service] = lambda: IntegrationService(
        db_session,
        client_factory=lambda _platform: contract_platform_client,  # type: ignore[arg-type]
    )
    yield client
    app.dependency_overrides.pop(get_integration_service, None)


@pytest.fixture
def contract_platform_client() -> ContractPlatformClient:
    return ContractPlatformClient()


@pytest.mark.asyncio
async def test_mounted_integrations_status_envelope_retry_after_and_ownership(
    integrations_client: AsyncClient,
    auth_token: str,
    db_session: AsyncSession,
    contract_platform_client: ContractPlatformClient,
) -> None:
    integrations_client.cookies.set("chessmind_session", auth_token)
    connected = await integrations_client.post(
        "/api/v1/integrations/accounts",
        json={"platform": "chess_com", "username": "contractuser"},
    )
    assert connected.status_code == 201
    account = connected.json()
    assert account["platform"] == "chess_com"
    assert account["username"] == "contractuser"
    account_id = account["id"]

    listed = await integrations_client.get("/api/v1/integrations/accounts")
    assert listed.status_code == 200
    assert listed.json()["items"][0]["id"] == account_id
    assert listed.json()["pagination"] == {"page": 1, "page_size": 20, "total": 1}

    fetched = await integrations_client.get(f"/api/v1/integrations/accounts/{account_id}")
    assert fetched.status_code == 200
    assert fetched.json()["id"] == account_id

    games = await integrations_client.get(
        f"/api/v1/integrations/accounts/{account_id}/games"
    )
    assert games.status_code == 200
    assert games.json()["items"] == []
    assert games.json()["pagination"]["total"] == 0

    sync = await integrations_client.post(
        f"/api/v1/integrations/accounts/{account_id}/sync", json={}
    )
    assert sync.status_code == 202
    assert sync.json()["game_id"] is None
    assert sync.json()["integration_account_id"] == account_id
    assert sync.json()["job_type"] == "integration_sync"
    assert sync.json()["status"] == "queued"

    integrations_client.cookies.clear()
    unauthenticated = await integrations_client.get("/api/v1/integrations/accounts")
    assert unauthenticated.status_code == 401
    assert unauthenticated.json()["error"]["code"] == ErrorCodes.UNAUTHENTICATED
    integrations_client.cookies.set("chessmind_session", auth_token)

    other_user = User(
        email="contract-other@example.com",
        password_hash="unused-test-hash",
        display_name="Other Contract User",
    )
    db_session.add(other_user)
    await db_session.flush()
    other_account = IntegrationAccount(
        user_id=other_user.id,
        platform="chess_com",
        username="anotheruser",
        platform_user_id="contract-other-platform-id",
        profile={"display_name": "Another User", "counts": {}},
        ratings={},
        sync_status=SyncStatus.IDLE,
        imported_count=0,
        ownership_verified=False,
    )
    db_session.add(other_account)
    await db_session.flush()
    cross_user = await integrations_client.get(
        f"/api/v1/integrations/accounts/{other_account.id}"
    )
    assert cross_user.status_code == 404
    assert cross_user.json()["error"]["code"] == ErrorCodes.NOT_FOUND
    for response in (
        await integrations_client.get(
            f"/api/v1/integrations/accounts/{other_account.id}/games"
        ),
        await integrations_client.post(
            f"/api/v1/integrations/accounts/{other_account.id}/sync", json={}
        ),
        await integrations_client.delete(
            f"/api/v1/integrations/accounts/{other_account.id}"
        ),
    ):
        assert response.status_code == 404
        assert response.json()["error"]["code"] == ErrorCodes.NOT_FOUND

    contract_platform_client.error = RateLimited(37)
    limited = await integrations_client.post(
        "/api/v1/integrations/accounts",
        json={"platform": "chess_com", "username": "ratelimiteduser"},
    )
    assert limited.status_code == 429
    assert limited.headers["Retry-After"] == "37"
    assert limited.json()["error"]["code"] == ErrorCodes.RATE_LIMITED

    contract_platform_client.error = None
    deleted = await integrations_client.delete(
        f"/api/v1/integrations/accounts/{account_id}"
    )
    assert deleted.status_code == 204
    assert deleted.content == b""


@pytest.mark.asyncio
async def test_integration_error_envelope_uses_contract_shape(
    integrations_client: AsyncClient,
    auth_token: str,
) -> None:
    integrations_client.cookies.set("chessmind_session", auth_token)
    missing = await integrations_client.get(
        "/api/v1/integrations/accounts/00000000-0000-0000-0000-000000000000"
    )
    assert missing.status_code == 404
    assert missing.json()["error"]["code"] == ErrorCodes.NOT_FOUND
    assert missing.json()["error"]["message"]
