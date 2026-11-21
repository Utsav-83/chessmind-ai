from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user
from app.core.config import get_settings
from app.core.database import get_db
from app.core.exceptions import ChessMindException, ErrorCodes
from app.core.rate_limit import login_rate_limiter
from app.models.user import User
from app.schemas.auth import AuthInput, MeResponse, UserResponse
from app.schemas.error import ErrorResponse
from app.services.auth import AuthService

router = APIRouter(prefix="/auth", tags=["auth"])
settings = get_settings()


def me_response(user: User) -> MeResponse:
    return MeResponse(
        user=UserResponse(
            id=user.id,
            email=user.email,
            display_name=user.display_name,
            created_at=user.created_at,
        )
    )


@router.post(
    "/register",
    response_model=MeResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="register",
    responses={
        201: {"description": "User registered"},
        409: {"model": ErrorResponse, "description": "Email already registered"},
        422: {"model": ErrorResponse, "description": "Validation error"},
    },
)
async def register(
    auth_input: AuthInput,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> MeResponse:
    """Register a new user (FR-01)."""
    auth_service = AuthService(db)
    user, token = await auth_service.register(auth_input)
    auth_service.set_auth_cookie(response, token)
    return me_response(user)


@router.post(
    "/login",
    response_model=MeResponse,
    operation_id="login",
    responses={
        200: {"description": "Login successful"},
        401: {"model": ErrorResponse, "description": "Invalid credentials"},
        422: {"model": ErrorResponse, "description": "Validation error"},
        429: {"model": ErrorResponse, "description": "Too many attempts"},
    },
)
async def login(
    auth_input: AuthInput,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> MeResponse:
    """Authenticate the user and set the session cookie (FR-01, NFR-04)."""
    client_ip = request.client.host if request.client else "unknown"
    # Key per IP + email: one account's failed logins must not lock every
    # other account behind the same source IP (the published Docker port
    # makes all clients share one bridge address).
    rate_key = f"login:{client_ip}:{auth_input.email.lower()}"
    allowed, _remaining = login_rate_limiter.is_allowed(rate_key)
    if not allowed:
        raise ChessMindException(
            ErrorCodes.INVALID_CREDENTIALS,
            "Too many login attempts. Please try again later.",
            status.HTTP_429_TOO_MANY_REQUESTS,
        )

    auth_service = AuthService(db)
    user, token = await auth_service.login(auth_input)

    # Reset the limiter only after a successful login
    login_rate_limiter.reset(rate_key)
    auth_service.set_auth_cookie(response, token)
    return me_response(user)


@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    operation_id="logout",
    responses={
        204: {"description": "Logged out"},
        401: {"model": ErrorResponse, "description": "Not authenticated"},
    },
)
async def logout(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Log out the current user and clear the session cookie (FR-01)."""
    auth_service = AuthService(db)
    await auth_service.logout(str(user.id))
    response = Response(status_code=status.HTTP_204_NO_CONTENT)
    auth_service.clear_auth_cookie(response)
    return response


@router.get(
    "/me",
    response_model=MeResponse,
    operation_id="getMe",
    responses={
        200: {"description": "Current user"},
        401: {"model": ErrorResponse, "description": "Not authenticated"},
    },
)
async def get_me(user: User = Depends(get_current_user)) -> MeResponse:
    """Get the current authenticated user (FR-01)."""
    return me_response(user)
