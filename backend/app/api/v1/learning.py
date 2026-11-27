"""Private learning profile, recommendation, and progress routes (FR-14–FR-16)."""

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user, get_db
from app.models.recommendation import Recommendation
from app.models.user import User
from app.schemas.learning import (
    CompletedActivities,
    LearningProfileResponse,
    LearningProgressResponse,
    LearningPuzzleHistoryItem,
    LearningThemeTrend,
    RecommendationResponse,
    ThemeStatistics,
)
from app.services.learning import LearningEvidenceService
from app.services.learning_recommendations import LearningRecommendationService

router = APIRouter(prefix="/learning", tags=["learning"])


def _serialize_recommendation(item: Recommendation) -> RecommendationResponse:
    return RecommendationResponse(
        id=item.id,
        user_id=item.user_id,
        puzzle_id=item.puzzle_id,
        theme=item.theme,
        reason=item.reason,
        priority=item.priority,
        status=item.status.value,
    )


@router.get(
    "/profile",
    response_model=LearningProfileResponse,
    operation_id="getLearningProfile",
)
async def get_learning_profile(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LearningProfileResponse:
    """Return the authenticated user's evidence-backed profile."""
    evidence = await LearningEvidenceService(db).build_profile(current_user.id)
    recommendations = await LearningRecommendationService(db).list_for_user(
        current_user.id
    )
    return LearningProfileResponse(
        user_id=evidence["user_id"],
        theme_stats_json={
            theme: ThemeStatistics(**stats)
            for theme, stats in evidence["theme_stats_json"].items()
        },
        confidence_json=evidence["confidence_json"],
        updated_at=evidence["updated_at"],
        recommendations=[_serialize_recommendation(item) for item in recommendations],
    )


@router.get(
    "/recommendations",
    response_model=list[RecommendationResponse],
    operation_id="listRecommendations",
)
async def list_recommendations(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[RecommendationResponse]:
    """Return targeted practice backed by the user's evidence and visible puzzles."""
    recommendations = await LearningRecommendationService(db).list_for_user(
        current_user.id
    )
    return [_serialize_recommendation(item) for item in recommendations]


@router.get(
    "/progress",
    response_model=LearningProgressResponse,
    operation_id="getLearningProgress",
)
async def get_learning_progress(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> LearningProgressResponse:
    """Return puzzle history, theme trends, and completed activity counts."""
    evidence = await LearningEvidenceService(db).build_profile(current_user.id)
    return LearningProgressResponse(
        user_id=evidence["user_id"],
        puzzle_history=[
            LearningPuzzleHistoryItem(**item) for item in evidence["puzzle_history"]
        ],
        theme_trends=[
            LearningThemeTrend(**item) for item in evidence["theme_trends"]
        ],
        excluded_games_without_user_color=evidence[
            "excluded_games_without_user_color"
        ],
        completed_activities=CompletedActivities(**evidence["completed_activities"]),
    )
