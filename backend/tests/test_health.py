import pytest
from httpx import AsyncClient


class TestHealthEndpoint:
    """Tests for the health check endpoint."""

    @pytest.mark.asyncio
    async def test_health_returns_200(self, client: AsyncClient):
        response = await client.get("/api/v1/health")
        assert response.status_code == 200

    @pytest.mark.asyncio
    async def test_health_response_structure(self, client: AsyncClient):
        response = await client.get("/api/v1/health")
        data = response.json()

        assert "status" in data
        assert "database" in data
        assert "worker_heartbeat_age_seconds" in data

        assert data["status"] in ("ok", "degraded")
        assert data["database"] in ("ok", "error")
        assert data["worker_heartbeat_age_seconds"] is None or isinstance(
            data["worker_heartbeat_age_seconds"], (int, float)
        )

    @pytest.mark.asyncio
    async def test_health_database_ok(self, client: AsyncClient):
        response = await client.get("/api/v1/health")
        data = response.json()
        # In test environment with test database, database should be ok
        assert data["database"] == "ok"
