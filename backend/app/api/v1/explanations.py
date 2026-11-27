"""Explanations API routes."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user, get_db
from app.models.explanation import Explanation
from app.models.game import Game
from app.models.position_analysis import PositionAnalysis
from app.models.user import User
from app.services.explanation import create_explanation_service

router = APIRouter(prefix="/games", tags=["explanations"])
# Contract path is POST /api/v1/explanations/{id}/retry (not under /games).
retry_router = APIRouter(prefix="/explanations", tags=["explanations"])


class ExplanationResponse(BaseModel):
    id: uuid.UUID
    position_analysis_id: uuid.UUID
    model_name: str
    prompt_version: str
    explanation_json: dict
    validation_status: str
    created_at: str


class ExplanationPageResponse(BaseModel):
    items: list[ExplanationResponse]
    pagination: dict


@router.get(
    "/{game_id}/explanations",
    response_model=ExplanationPageResponse,
    operation_id="listExplanations",
)
async def list_explanations(
    game_id: uuid.UUID,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExplanationPageResponse:
    """List AI explanations for game positions."""
    # Verify game exists and belongs to user
    game_stmt = select(Game).where(Game.id == game_id, Game.user_id == current_user.id)
    game_result = await db.execute(game_stmt)
    game = game_result.scalar_one_or_none()
    if game is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Game not found", "request_id": ""}},
        )

    # Get explanations via position analyses
    explanation_stmt = (
        select(Explanation)
        .join(PositionAnalysis, Explanation.position_analysis_id == PositionAnalysis.id)
        .where(PositionAnalysis.game_id == game_id)
        .order_by(Explanation.created_at.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    explanation_result = await db.execute(explanation_stmt)
    explanations = explanation_result.scalars().all()

    # Count total
    from sqlalchemy import func
    count_stmt = (
        select(func.count())
        .select_from(Explanation)
        .join(PositionAnalysis, Explanation.position_analysis_id == PositionAnalysis.id)
        .where(PositionAnalysis.game_id == game_id)
    )
    total_result = await db.execute(count_stmt)
    total = total_result.scalar() or 0

    return ExplanationPageResponse(
        items=[
            ExplanationResponse(
                id=e.id,
                position_analysis_id=e.position_analysis_id,
                model_name=e.model_name,
                prompt_version=e.prompt_version,
                explanation_json=e.explanation_json,
                validation_status=e.validation_status.value,
                created_at=e.created_at.isoformat(),
            )
            for e in explanations
        ],
        pagination={"page": page, "page_size": page_size, "total": total},
    )


@retry_router.post(
    "/{explanation_id}/retry",
    response_model=ExplanationResponse,
    status_code=status.HTTP_202_ACCEPTED,
    operation_id="retryExplanation",
)
async def retry_explanation(
    explanation_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ExplanationResponse:
    """Retry an explanation generation."""
    # Get explanation and verify ownership
    stmt = (
        select(Explanation)
        .join(PositionAnalysis, Explanation.position_analysis_id == PositionAnalysis.id)
        .join(Game, PositionAnalysis.game_id == Game.id)
        .where(Explanation.id == explanation_id, Game.user_id == current_user.id)
    )
    result = await db.execute(stmt)
    explanation = result.scalar_one_or_none()

    if explanation is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error": {
                    "code": "NOT_FOUND",
                    "message": "Explanation not found",
                    "request_id": "",
                }
            },
        )

    # Retry via service
    explanation_service = await create_explanation_service(db)
    new_explanation = await explanation_service.retry_explanation(explanation_id)

    return ExplanationResponse(
        id=new_explanation.id,
        position_analysis_id=new_explanation.position_analysis_id,
        model_name=new_explanation.model_name,
        prompt_version=new_explanation.prompt_version,
        explanation_json=new_explanation.explanation_json,
        validation_status=new_explanation.validation_status.value,
        created_at=new_explanation.created_at.isoformat(),
    )
