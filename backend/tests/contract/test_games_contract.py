from pathlib import Path

import pytest
from httpx import AsyncClient

FIXTURES_DIR = Path(__file__).parent.parent / "fixtures"


class TestGamesContract:
    """Contract tests for games endpoints (FR-01 authenticated access)."""

    @pytest.mark.asyncio
    async def test_upload_game_contract(
        self, client: AsyncClient, auth_token: str, openapi_spec,
        validate_response_against_openapi,
    ):
        """Test POST /api/v1/games/upload matches contract."""
        pgn = (FIXTURES_DIR / "valid_mate.pgn").read_bytes()
        response = await client.post(
            "/api/v1/games/upload",
            files={"file": ("mate.pgn", pgn, "application/x-chess-pgn")},
        )
        assert response.status_code == 201
        data = response.json()
        validate_response_against_openapi(data, "uploadGame", openapi_spec)
        assert "id" in data
        assert len(data["moves"]) == 7

    @pytest.mark.asyncio
    async def test_list_games_contract(
        self, client: AsyncClient, auth_token: str, openapi_spec,
        validate_response_against_openapi,
    ):
        """Test GET /api/v1/games matches contract."""
        response = await client.get("/api/v1/games")
        assert response.status_code == 200
        data = response.json()
        validate_response_against_openapi(data, "listGames", openapi_spec)
        assert "items" in data
        assert "pagination" in data

    @pytest.mark.asyncio
    async def test_get_game_contract(
        self, client: AsyncClient, auth_token: str, uploaded_game_id: str, openapi_spec,
        validate_response_against_openapi,
    ):
        """Test GET /api/v1/games/{id} matches contract."""
        response = await client.get(f"/api/v1/games/{uploaded_game_id}")
        assert response.status_code == 200
        data = response.json()
        validate_response_against_openapi(data, "getGame", openapi_spec)
        assert len(data["moves"]) == 7

    @pytest.mark.asyncio
    async def test_get_game_not_found_contract(self, client: AsyncClient, auth_token: str):
        """Test GET /api/v1/games/{id} returns the error envelope for a miss."""
        response = await client.get("/api/v1/games/00000000-0000-0000-0000-000000000000")
        assert response.status_code == 404
        body = response.json()
        assert body["error"]["code"] == "NOT_FOUND"
        assert body["error"]["request_id"]
