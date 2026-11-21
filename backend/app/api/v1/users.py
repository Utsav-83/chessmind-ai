from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.audit import audit_log
from app.core.database import get_db
from app.models.user import User
from app.schemas.auth import UserExportResponse
from app.schemas.error import ErrorResponse
from app.services.auth import AuthService

router = APIRouter(prefix="/users", tags=["auth"])


@router.delete(
    "/me",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteMe",
    responses={
        204: {"description": "Account deleted"},
        401: {"model": ErrorResponse, "description": "Not authenticated"},
    },
)
async def delete_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Delete the current user account and all their data (NFR-05)."""
    auth_service = AuthService(db)
    await auth_service.delete_user(str(user.id))
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    auth_service.clear_auth_cookie(response)
    return response


@router.get(
    "/me/export",
    response_model=UserExportResponse,
    operation_id="exportMe",
    responses={
        200: {"description": "User data export"},
        401: {"model": ErrorResponse, "description": "Not authenticated"},
    },
)
async def export_me(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> UserExportResponse:
    """Export the current user's games, analyses and puzzle attempts (NFR-05)."""
    auth_service = AuthService(db)
    data = await auth_service.export_user_data(str(user.id))
    if data is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")

    await audit_log(
        db,
        user_id=user.id,
        event_type="export",
        entity_type="user",
        entity_id=user.id,
        metadata={"exported": True},
    )
    return UserExportResponse(**data)


@router.delete(
    "/me/export",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="deleteMeExport",
    responses={
        204: {"description": "Export request removed"},
        401: {"model": ErrorResponse, "description": "Not authenticated"},
    },
)
async def delete_export(
    user: User = Depends(get_current_user),
) -> Response:
    """Remove a pending export request (no-op; exports are generated on demand)."""
    return Response(status_code=status.HTTP_204_NO_CONTENT)
