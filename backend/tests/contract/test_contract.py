import pytest
from httpx import AsyncClient


class TestContractValidation:
    """Contract tests that validate API responses against OpenAPI spec."""

    @pytest.mark.asyncio
    async def test_health_endpoint_contract(
        self, client: AsyncClient, openapi_spec, validate_response_against_openapi
    ):
        """Test GET /api/v1/health matches contract."""
        response = await client.get("/api/v1/health")
        assert response.status_code == 200

        # Validate against OpenAPI spec
        validate_response_against_openapi(response.json(), "health", openapi_spec)


# This file will be extended as more endpoints are implemented.
# Each new endpoint should have a contract test like the one above.
