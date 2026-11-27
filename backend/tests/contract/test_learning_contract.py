"""Learning endpoint contract tests for P13 (FR-14, FR-15, FR-16)."""

import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_FR_14_FR_16_learning_profile_and_progress_match_contract(
    client: AsyncClient,
    auth_token: str,
    openapi_spec: dict,
    validate_response_against_openapi,
) -> None:
    profile_response = await client.get("/api/v1/learning/profile")
    assert profile_response.status_code == 200
    profile = profile_response.json()
    validate_response_against_openapi(profile, "getLearningProfile", openapi_spec)
    assert profile["user_id"]
    assert profile["theme_stats_json"] == {}
    assert profile["confidence_json"] == {}
    assert profile["recommendations"] == []
    assert not any("accuracy" in key for key in profile)

    recommendations_response = await client.get("/api/v1/learning/recommendations")
    assert recommendations_response.status_code == 200
    validate_response_against_openapi(
        recommendations_response.json(), "listRecommendations", openapi_spec
    )
    assert recommendations_response.json() == []

    progress_response = await client.get("/api/v1/learning/progress")
    assert progress_response.status_code == 200
    progress = progress_response.json()
    validate_response_against_openapi(progress, "getLearningProgress", openapi_spec)
    assert progress == {
        "user_id": profile["user_id"],
        "puzzle_history": [],
        "theme_trends": [],
        "excluded_games_without_user_color": 0,
        "completed_activities": {
            "analyzed_games": 0,
            "solved_puzzles": 0,
            "total": 0,
        },
    }
    assert not any("accuracy" in key for key in progress)

    client.cookies.clear()
    unauthenticated = await client.get("/api/v1/learning/progress")
    assert unauthenticated.status_code == 401
    assert unauthenticated.json()["error"]["code"] == "UNAUTHENTICATED"
