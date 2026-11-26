import re
from datetime import datetime
from typing import Annotated, Literal, cast
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.database import get_db
from app.core.exceptions import ChessMindException, ErrorCodes
from app.integrations.client import (
    InvalidUsername,
    PlatformUnavailable,
    RateLimited,
    UserNotFound,
)
from app.integrations.service import AlreadyLinkedError, IntegrationService
from app.models.user import User
from app.schemas.game import PageMeta
from app.schemas.integration import (
    IntegrationAccount,
    IntegrationAccountPage,
    IntegrationConnectRequest,
    IntegrationGame,
    IntegrationGamePage,
    IntegrationOpponent,
    IntegrationSyncRequest,
)
from app.schemas.job import JobResponse

router = APIRouter(prefix="/integrations", tags=["integrations"])


def get_integration_service(
    db: AsyncSession = Depends(get_db),
) -> IntegrationService:
    return IntegrationService(db)


def _integration_error(
    code: str,
    message: str,
    status_code: int,
    headers: dict[str, str] | None = None,
) -> ChessMindException:
    return ChessMindException(code, message, status_code, headers=headers)


def _raise_platform_error(error: Exception) -> None:
    if isinstance(error, UserNotFound):
        raise _integration_error(
            ErrorCodes.USER_NOT_FOUND, str(error), status.HTTP_404_NOT_FOUND
        ) from error
    if isinstance(error, RateLimited):
        raise _integration_error(
            ErrorCodes.RATE_LIMITED,
            str(error),
            status.HTTP_429_TOO_MANY_REQUESTS,
            headers={"Retry-After": str(error.retry_after)},
        ) from error
    if isinstance(error, PlatformUnavailable):
        raise _integration_error(
            ErrorCodes.PLATFORM_UNAVAILABLE, str(error), status.HTTP_502_BAD_GATEWAY
        ) from error
    if isinstance(error, InvalidUsername):
        raise _integration_error(
            ErrorCodes.INVALID_USERNAME, str(error), status.HTTP_422_UNPROCESSABLE_ENTITY
        ) from error


@router.get(
    "/accounts",
    response_model=IntegrationAccountPage,
    operation_id="listIntegrations",
    responses={401: {"description": "Not authenticated"}},
)
async def list_accounts(
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
    user: User = Depends(get_current_user),
    service: IntegrationService = Depends(get_integration_service),
) -> IntegrationAccountPage:
    accounts = await service.list_accounts(user.id)
    total = len(accounts)
    start = (page - 1) * page_size
    return IntegrationAccountPage(
        items=[
            IntegrationAccount.model_validate(account)
            for account in accounts[start : start + page_size]
        ],
        pagination=PageMeta(page=page, page_size=page_size, total=total),
    )


@router.post(
    "/accounts",
    response_model=IntegrationAccount,
    status_code=status.HTTP_201_CREATED,
    operation_id="connectIntegrationAccount",
    responses={
        401: {"description": "Not authenticated"},
        404: {"description": "Platform user not found"},
        409: {"description": "Account already linked"},
        422: {"description": "Invalid username"},
        429: {"description": "Platform rate limited"},
        502: {"description": "Platform unavailable"},
    },
)
async def connect_account(
    request: IntegrationConnectRequest,
    user: User = Depends(get_current_user),
    service: IntegrationService = Depends(get_integration_service),
) -> IntegrationAccount:
    if not re.fullmatch(r"[A-Za-z0-9_-]{2,30}", request.username):
        raise _integration_error(
            ErrorCodes.INVALID_USERNAME,
            "Username must be 2-30 characters using only letters, numbers, underscores, "
            "or hyphens.",
            status.HTTP_422_UNPROCESSABLE_ENTITY,
        )
    try:
        account = await service.connect_account(user.id, request.platform, request.username)
        return IntegrationAccount.model_validate(account)
    except AlreadyLinkedError as error:
        raise _integration_error(
            ErrorCodes.ALREADY_LINKED, str(error), status.HTTP_409_CONFLICT
        ) from error
    except (UserNotFound, RateLimited, PlatformUnavailable, InvalidUsername) as error:
        _raise_platform_error(error)
        raise


@router.get(
    "/accounts/{id}",
    response_model=IntegrationAccount,
    operation_id="getIntegrationAccount",
    responses={
        401: {"description": "Not authenticated"},
        404: {"description": "Account not found"},
    },
)
async def get_account(
    id: UUID,
    user: User = Depends(get_current_user),
    service: IntegrationService = Depends(get_integration_service),
) -> IntegrationAccount:
    account = await service.get_account(id, user.id)
    if account is None:
        raise _integration_error(
            ErrorCodes.NOT_FOUND, "Account not found", status.HTTP_404_NOT_FOUND
        )
    return IntegrationAccount.model_validate(account)


@router.delete(
    "/accounts/{id}",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteIntegrationAccount",
    responses={
        401: {"description": "Not authenticated"},
        404: {"description": "Account not found"},
    },
)
async def delete_account(
    id: UUID,
    delete_games: bool = False,
    user: User = Depends(get_current_user),
    service: IntegrationService = Depends(get_integration_service),
) -> Response:
    deleted = await service.delete_account(id, user.id, delete_games=delete_games)
    if not deleted:
        raise _integration_error(
            ErrorCodes.NOT_FOUND, "Account not found", status.HTTP_404_NOT_FOUND
        )
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post(
    "/accounts/{id}/sync",
    response_model=JobResponse,
    status_code=status.HTTP_202_ACCEPTED,
    operation_id="syncIntegrationAccount",
    responses={
        401: {"description": "Not authenticated"},
        404: {"description": "Account not found"},
        409: {"description": "Sync already in progress"},
        422: {"description": "Invalid date range"},
        429: {"description": "Platform rate limited"},
        502: {"description": "Platform unavailable"},
    },
)
async def sync_account(
    id: UUID,
    request: IntegrationSyncRequest | None = None,
    user: User = Depends(get_current_user),
    service: IntegrationService = Depends(get_integration_service),
) -> JobResponse:
    """Queue an account sync and return its pollable job."""
    sync_request = request or IntegrationSyncRequest()
    job = await service.sync_account(
        id,
        user.id,
        max_games=sync_request.max_games,
        since=sync_request.since,
        until=sync_request.until,
        time_class=sync_request.filters.time_class,
        rated=sync_request.filters.rated,
    )
    await service.db.commit()
    await service.db.refresh(job)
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
    "/accounts/{id}/games",
    response_model=IntegrationGamePage,
    operation_id="listIntegrationGames",
    responses={
        401: {"description": "Not authenticated"},
        404: {"description": "Account not found"},
    },
)
async def list_integration_games(
    id: UUID,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
    time_class: Literal["bullet", "blitz", "rapid", "daily", "classical"] | None = None,
    result: Literal["win", "loss", "draw"] | None = None,
    colour: Literal["white", "black"] | None = None,
    rated: bool | None = None,
    since: datetime | None = None,
    until: datetime | None = None,
    sort: Literal["played_at_desc", "played_at_asc"] = "played_at_desc",
    user: User = Depends(get_current_user),
    service: IntegrationService = Depends(get_integration_service),
) -> IntegrationGamePage:
    try:
        games, total = await service.list_games(
            id, user.id, page, page_size, time_class, result, colour, rated, since, until, sort
        )
    except ValueError as error:
        if str(error) == "Account not found":
            raise _integration_error(
                ErrorCodes.NOT_FOUND, "Account not found", status.HTTP_404_NOT_FOUND
            ) from error
        raise
    return IntegrationGamePage(
        items=[
            IntegrationGame(
                id=game.id,
                game_id=game.game_id,
                platform_game_id=game.platform_game_id,
                url=game.url,
                time_control=game.time_control,
                time_class=cast(
                    Literal["bullet", "blitz", "rapid", "daily", "classical"],
                    game.time_class.value,
                ),
                rated=game.rated,
                result=cast(Literal["win", "loss", "draw"], game.result.value),
                colour=cast(Literal["white", "black"], game.colour.value),
                opponent=IntegrationOpponent(
                    name=game.opponent_name,
                    rating=game.opponent_rating,
                ),
                played_at=game.played_at,
                opening=game.opening,
                eco=game.eco,
                termination=game.termination,
            )
            for game in games
        ],
        pagination=PageMeta(page=page, page_size=page_size, total=total),
    )
