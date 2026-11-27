from __future__ import annotations

from datetime import UTC, date, datetime
from types import SimpleNamespace
from uuid import UUID

import pytest
from httpx import ASGITransport, AsyncClient

from app.api.v1.deps import get_current_user
from app.api.v1.historical import get_historical_service
from app.core.database import get_db
from app.core.exceptions import ChessMindException, ErrorCodes
from app.main import app
from app.models.game import SourceType, UserColor
from app.schemas.game import MoveResponse
from app.services.historical.adapters import SourceUnavailableError

_USER_ID = UUID("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa")
_CANDIDATE_ID = UUID("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")
_CONTRACT_OPERATIONS = ("searchHistoricalGames", "importHistoricalGame")
class _FakeHistoricalService:
    async def search(self, _filters):
        return [
            SimpleNamespace(
                id=_CANDIDATE_ID,
                source_name="local_dataset",
                source_ref="game-1.pgn",
                white="Alice Example",
                black="Bob Example",
                event="Example Open",
                played_at=date(2024, 1, 2),
                round="1",
                result="1-0",
                pgn_ref="game-1.pgn",
            )
        ]

    async def import_candidate(self, candidate_id, _user_id):
        if candidate_id != _CANDIDATE_ID:
            raise ChessMindException(ErrorCodes.NOT_FOUND, "Historical candidate not found.", 404)
        game = SimpleNamespace(
            id=UUID("cccccccc-cccc-4ccc-8ccc-cccccccccccc"),
            user_id=_USER_ID,
            source_type=SourceType.HISTORICAL,
            source_name="local_dataset",
            source_url="local-dataset://game-1.pgn",
            players={"white": "Alice Example", "black": "Bob Example"},
            event="Example Open",
            played_at=date(2024, 1, 2),
            round="1",
            result="1-0",
            user_color=UserColor.UNKNOWN,
            pgn_text="[White \"Alice Example\"]\n[Black \"Bob Example\"]\n\n1. e4 e5 *",
            created_at=datetime(2024, 1, 2, tzinfo=UTC),
        )
        return game, [
            MoveResponse(
                ply=1,
                san="e4",
                uci="e2e4",
                fen_before="before",
                fen_after="after",
            )
        ]


@pytest.fixture
def historical_overrides():
    async def current_user():
        return SimpleNamespace(id=_USER_ID)

    async def db_session():
        yield None

    app.dependency_overrides[get_current_user] = current_user
    app.dependency_overrides[get_db] = db_session
    app.dependency_overrides[get_historical_service] = lambda: _FakeHistoricalService()
    yield
    app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_fr09_searchHistoricalGames_returns_candidate_contract(historical_overrides):
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers={"Origin": "http://localhost:3000"},
    ) as client:
        response = await client.post(
            "/api/v1/historical-games/search",
            json={"white": "Alice Example", "black": "Bob Example"},
        )

    assert response.status_code == 200
    assert response.json()[0]["id"] == str(_CANDIDATE_ID)
    assert response.json()[0]["pgn_ref"] == "game-1.pgn"


@pytest.mark.asyncio
async def test_fr11_importHistoricalGame_returns_created_game(historical_overrides):
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers={"Origin": "http://localhost:3000"},
    ) as client:
        response = await client.post(f"/api/v1/historical-games/{_CANDIDATE_ID}/import")

    assert response.status_code == 201
    assert response.json()["source_type"] == "historical"
    assert response.json()["source_url"] == "local-dataset://game-1.pgn"
    assert response.json()["moves"][0]["san"] == "e4"


@pytest.mark.asyncio
async def test_fr11_importHistoricalGame_returns_not_found_error_envelope(historical_overrides):
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers={"Origin": "http://localhost:3000"},
    ) as client:
        response = await client.post(
            "/api/v1/historical-games/dddddddd-dddd-4ddd-8ddd-dddddddddddd/import"
        )

    assert response.status_code == 404
    assert response.json()["error"]["code"] == ErrorCodes.NOT_FOUND


@pytest.mark.asyncio
async def test_fr09_searchHistoricalGames_requires_authentication():
    app.dependency_overrides.clear()

    async def db_session():
        yield None

    app.dependency_overrides[get_db] = db_session
    try:
        async with AsyncClient(
            transport=ASGITransport(app=app),
            base_url="http://test",
            headers={"Origin": "http://localhost:3000"},
        ) as client:
            response = await client.post(
                "/api/v1/historical-games/search",
                json={"white": "Alice", "black": "Bob"},
            )
    finally:
        app.dependency_overrides.clear()

    assert response.status_code == 401
    assert response.json()["error"]["code"] == ErrorCodes.UNAUTHENTICATED


@pytest.mark.asyncio
async def test_fr09_searchHistoricalGames_returns_source_unavailable_envelope(
    historical_overrides,
):
    class _UnavailableService:
        async def search(self, _filters):
            raise SourceUnavailableError()

    app.dependency_overrides[get_historical_service] = lambda: _UnavailableService()
    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        headers={"Origin": "http://localhost:3000"},
    ) as client:
        response = await client.post(
            "/api/v1/historical-games/search",
            json={"white": "Alice Example", "black": "Bob Example"},
        )

    assert response.status_code == 503
    assert response.json()["error"]["code"] == ErrorCodes.SOURCE_UNAVAILABLE
