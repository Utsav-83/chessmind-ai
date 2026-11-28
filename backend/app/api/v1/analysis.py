"""Analysis API routes."""

import uuid
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator, model_serializer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user, get_db
from app.models.analysis_job import JobStatus, JobType
from app.models.game import Game
from app.models.position_analysis import PositionAnalysis
from app.models.user import User
from app.schemas.job import JobResponse
from app.services.analysis import create_analysis_service
from app.services.job_queue import JobQueue

router = APIRouter(prefix="/games", tags=["analysis"])


class StartAnalysisRequest(BaseModel):
    depth: int | None = Field(default=None, ge=1, le=30)
    multipv: int | None = Field(default=None, ge=1, le=3)
    plies: list[int] | None = Field(default=None)


class EvaluationResponse(BaseModel):
    """Contract ``Evaluation``: a White-perspective centipawn or mate score."""

    perspective: Literal["white"] = "white"
    cp: int | None = None
    mate_in: int | None = None

    @model_serializer(mode="wrap")
    def _serialize_single_score(self, handler: Any) -> dict[str, Any]:
        data: dict[str, Any] = handler(self)
        if self.cp is None:
            data.pop("cp", None)
        if self.mate_in is None:
            data.pop("mate_in", None)
        return data


def build_evaluation(cp: int | None, mate_in: int | None) -> EvaluationResponse:
    if mate_in is not None:
        return EvaluationResponse(mate_in=mate_in)
    return EvaluationResponse(cp=cp if cp is not None else 0)


class PositionResponse(BaseModel):
    id: uuid.UUID
    game_id: uuid.UUID
    ply: int
    fen: str
    played_move: str | None = None
    eval_before: EvaluationResponse
    eval_after: EvaluationResponse
    eval_loss: float | None = None
    best_move: str | None = None
    pv: list[str]
    depth: int
    nodes: int
    label: str
    is_critical: bool

    @field_validator("eval_loss", mode="before")
    @classmethod
    def _clamp_eval_loss(cls, value: Any) -> float | None:
        if value is None:
            return None
        return max(float(value), 0.0)


@router.post(
    "/{game_id}/analysis",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
    operation_id="startAnalysis",
)
async def start_analysis(
    game_id: uuid.UUID,
    request: StartAnalysisRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobResponse:
    """Start engine analysis for a game.

    Returns 202 with job_id. Poll GET /api/v1/analysis-jobs/{id} for status.
    """
    # Verify game exists and belongs to user
    stmt = select(Game).where(Game.id == game_id, Game.user_id == current_user.id)
    game_result = await db.execute(stmt)
    game = game_result.scalar_one_or_none()
    if game is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Game not found", "request_id": ""}},
        )

    analysis_service = await create_analysis_service(db)
    job = await analysis_service.start_analysis(
        game_id=game_id,
        user_id=current_user.id,
        depth=request.depth,
        multipv=request.multipv,
        plies=request.plies,
    )

    return JobResponse(
        id=job.id,
        game_id=job.game_id,
        integration_account_id=job.integration_account_id,
        user_id=job.user_id,
        status=job.status.value,
        progress=job.progress,
        job_type=job.job_type.value,
        settings_json=job.settings_json,
        engine_name=job.engine_name,
        engine_version=job.engine_version,
        depth=job.depth,
        time_limit_ms=job.time_limit_ms,
        multipv=job.multipv,
        error=job.error,
        created_at=job.created_at.isoformat(),
        started_at=job.started_at.isoformat() if job.started_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
    )


class StartExplanationRequest(BaseModel):
    position_analysis_id: uuid.UUID


@router.post(
    "/{game_id}/explanations",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
    operation_id="startExplanation",
)
async def start_explanation(
    game_id: uuid.UUID,
    request: StartExplanationRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobResponse:
    """Start explanation generation for a position.

    Returns 202 with job_id. Poll GET /api/v1/analysis-jobs/{id} for status.
    """
    # Verify game exists and belongs to user
    stmt = select(Game).where(Game.id == game_id, Game.user_id == current_user.id)
    game_result = await db.execute(stmt)
    game = game_result.scalar_one_or_none()
    if game is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Game not found", "request_id": ""}},
        )

    # Verify position analysis exists and belongs to game
    position_stmt = select(PositionAnalysis).where(
        PositionAnalysis.id == request.position_analysis_id,
        PositionAnalysis.game_id == game_id,
    )
    position_result = await db.execute(position_stmt)
    pos = position_result.scalar_one_or_none()
    if pos is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error": {
                    "code": "NOT_FOUND",
                    "message": "Position analysis not found",
                    "request_id": "",
                }
            },
        )

    job_queue = JobQueue(db)
    job = await job_queue.enqueue(
        game_id=game_id,
        user_id=current_user.id,
        job_type=JobType.EXPLAIN,
        settings={"position_analysis_id": str(request.position_analysis_id)},
    )
    await db.commit()

    return JobResponse(
        id=job.id,
        game_id=job.game_id,
        integration_account_id=job.integration_account_id,
        user_id=job.user_id,
        status=job.status.value,
        progress=job.progress,
        job_type=job.job_type.value,
        settings_json=job.settings_json,
        engine_name=job.engine_name,
        engine_version=job.engine_version,
        depth=job.depth,
        time_limit_ms=job.time_limit_ms,
        multipv=job.multipv,
        error=job.error,
        created_at=job.created_at.isoformat(),
        started_at=job.started_at.isoformat() if job.started_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
    )


@router.get(
    "/{game_id}/analysis",
    response_model=list[PositionResponse],
    operation_id="getGameAnalysis",
)
async def get_game_analysis(
    game_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PositionResponse]:
    """Get analysis report for a game."""
    # Verify game exists and belongs to user
    stmt = select(Game).where(Game.id == game_id, Game.user_id == current_user.id)
    game_result = await db.execute(stmt)
    game = game_result.scalar_one_or_none()
    if game is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Game not found", "request_id": ""}},
        )

    # Get position analyses
    position_stmt = (
        select(PositionAnalysis)
        .where(PositionAnalysis.game_id == game_id)
        .order_by(PositionAnalysis.ply)
    )
    position_result = await db.execute(position_stmt)
    positions = position_result.scalars().all()

    return [
        PositionResponse(
            id=p.id,
            game_id=p.game_id,
            ply=p.ply,
            fen=p.fen,
            played_move=p.played_move,
            eval_before=build_evaluation(p.eval_before_cp, p.eval_before_mate),
            eval_after=build_evaluation(p.eval_after_cp, p.eval_after_mate),
            eval_loss=p.eval_loss,
            best_move=p.best_move,
            pv=p.pv,
            depth=p.depth,
            nodes=p.nodes,
            label=p.label.value,
            is_critical=p.is_critical,
        )
        for p in positions
    ]


# Analysis jobs routes
jobs_router = APIRouter(prefix="/analysis-jobs", tags=["analysis"])


@jobs_router.get(
    "/{job_id}",
    response_model=JobResponse,
    operation_id="getAnalysisJob",
)
async def get_analysis_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobResponse:
    """Get status of an analysis job."""
    job_queue = JobQueue(db)
    job = await job_queue.get_job(job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Job not found", "request_id": ""}},
        )

    # Verify ownership
    if job.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Job not found", "request_id": ""}},
        )

    return JobResponse(
        id=job.id,
        game_id=job.game_id,
        integration_account_id=job.integration_account_id,
        user_id=job.user_id,
        status=job.status.value,
        progress=job.progress,
        job_type=job.job_type.value,
        settings_json=job.settings_json,
        engine_name=job.engine_name,
        engine_version=job.engine_version,
        depth=job.depth,
        time_limit_ms=job.time_limit_ms,
        multipv=job.multipv,
        error=job.error,
        created_at=job.created_at.isoformat(),
        started_at=job.started_at.isoformat() if job.started_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
    )


@jobs_router.post(
    "/{job_id}/retry",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
    operation_id="retryAnalysisJob",
)
async def retry_analysis_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobResponse:
    """Retry a failed analysis job."""
    job_queue = JobQueue(db)
    job = await job_queue.get_job(job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Job not found", "request_id": ""}},
        )

    if job.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Job not found", "request_id": ""}},
        )

    if job.status != JobStatus.FAILED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "error": {
                    "code": "INVALID_STATE",
                    "message": "Only failed jobs can be retried",
                    "request_id": "",
                }
            },
        )

    # Reset job to queued
    job.status = JobStatus.QUEUED
    job.progress = 0.0
    job.started_at = None
    job.finished_at = None
    job.heartbeat_at = None
    job.error = None
    await db.commit()
    await db.refresh(job)

    return JobResponse(
        id=job.id,
        game_id=job.game_id,
        integration_account_id=job.integration_account_id,
        user_id=job.user_id,
        status=job.status.value,
        progress=job.progress,
        job_type=job.job_type.value,
        settings_json=job.settings_json,
        engine_name=job.engine_name,
        engine_version=job.engine_version,
        depth=job.depth,
        time_limit_ms=job.time_limit_ms,
        multipv=job.multipv,
        error=job.error,
        created_at=job.created_at.isoformat(),
        started_at=job.started_at.isoformat() if job.started_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
    )


@jobs_router.post(
    "/{job_id}/cancel",
    response_model=JobResponse,
    operation_id="cancelAnalysisJob",
)
async def cancel_analysis_job(
    job_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JobResponse:
    """Cancel a running or queued analysis job."""
    job_queue = JobQueue(db)
    job = await job_queue.get_job(job_id)
    if job is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Job not found", "request_id": ""}},
        )

    if job.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Job not found", "request_id": ""}},
        )

    if job.status not in (JobStatus.QUEUED, JobStatus.RUNNING):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "error": {
                    "code": "INVALID_STATE",
                    "message": "Only queued or running jobs can be cancelled",
                    "request_id": "",
                }
            },
        )

    success = await job_queue.cancel_job(job_id)
    if not success:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "error": {
                    "code": "INVALID_STATE",
                    "message": "Job could not be cancelled",
                    "request_id": "",
                }
            },
        )

    await db.refresh(job)

    return JobResponse(
        id=job.id,
        game_id=job.game_id,
        integration_account_id=job.integration_account_id,
        user_id=job.user_id,
        status=job.status.value,
        progress=job.progress,
        job_type=job.job_type.value,
        settings_json=job.settings_json,
        engine_name=job.engine_name,
        engine_version=job.engine_version,
        depth=job.depth,
        time_limit_ms=job.time_limit_ms,
        multipv=job.multipv,
        error=job.error,
        created_at=job.created_at.isoformat(),
        started_at=job.started_at.isoformat() if job.started_at else None,
        finished_at=job.finished_at.isoformat() if job.finished_at else None,
    )


# jobs_router is exported and mounted in main.py at /analysis-jobs (contract path).
