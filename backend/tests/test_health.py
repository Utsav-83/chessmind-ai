from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.worker_heartbeat import WorkerHeartbeat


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

    @pytest.mark.asyncio
    async def test_NFR_07_health_reports_recent_worker_heartbeat(
        self, db_session: AsyncSession, client: AsyncClient
    ):
        db_session.add(
            WorkerHeartbeat(worker_id="health-test-worker", last_seen_at=datetime.now(UTC))
        )
        await db_session.flush()

        response = await client.get("/api/v1/health")
        age = response.json()["worker_heartbeat_age_seconds"]

        assert response.status_code == 200
        assert isinstance(age, (int, float))
        assert 0 <= age < 5
