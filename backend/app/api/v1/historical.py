"""Authenticated historical game search and import routes (FR-09–FR-11)."""

from pathlib import Path
from uuid import UUID

from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.models.user import User
from app.schemas.game import GameUploadResponse
from app.schemas.historical import HistoricalCandidateResponse, HistoricalSearchRequest
from app.services.historical.adapters import LocalDatasetAdapter, SearchFilters, SourceAdapter
from app.services.historical.resolver import HistoricalService

router = APIRouter(prefix="/historical-games", tags=["historical"])


def get_source_adapter(db: AsyncSession = Depends(get_db)) -> SourceAdapter:
    return LocalDatasetAdapter(db, Path(get_settings().HISTORICAL_PGN_DIR))


def get_historical_service(
    db: AsyncSession = Depends(get_db),
    adapter: SourceAdapter = Depends(get_source_adapter),
) -> HistoricalService:
    return HistoricalService(db, adapter)


@router.post(
    "/search",
    response_model=list[HistoricalCandidateResponse],
    operation_id="searchHistoricalGames",
    responses={
        401: {"description": "Not authenticated"},
        503: {"description": "Source unavailable"},
    },
)
async def search_historical_games(
    request: HistoricalSearchRequest,
    _user: User = Depends(get_current_user),
    service: HistoricalService = Depends(get_historical_service),
) -> list[HistoricalCandidateResponse]:
    filters = SearchFilters(**request.model_dump())
    candidates = await service.search(filters)
    return [HistoricalCandidateResponse.model_validate(item) for item in candidates]


@router.post(
    "/{candidate_id}/import",
    response_model=GameUploadResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="importHistoricalGame",
    responses={
        401: {"description": "Not authenticated"},
        404: {"description": "Candidate not found"},
        503: {"description": "Source unavailable"},
    },
)
async def import_historical_game(
    candidate_id: UUID,
    user: User = Depends(get_current_user),
    service: HistoricalService = Depends(get_historical_service),
) -> GameUploadResponse:
    game, moves = await service.import_candidate(candidate_id, user.id)
    return GameUploadResponse(
        id=game.id,
        user_id=game.user_id,
        source_type=game.source_type.value,
        source_name=game.source_name,
        source_url=game.source_url,
        players=game.players,
        event=game.event,
        played_at=game.played_at,
        round=game.round,
        result=game.result,
        user_color=game.user_color.value if game.user_color else None,
        pgn_text=game.pgn_text,
        moves=moves,
        created_at=game.created_at,
    )
