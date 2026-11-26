import uuid

from fastapi import Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.logging import get_logger

logger = get_logger(__name__)


class ErrorDetail(BaseModel):
    code: str
    message: str
    request_id: str = Field(default_factory=lambda: str(uuid.uuid4()))


class ErrorResponse(BaseModel):
    error: ErrorDetail


class ChessMindException(Exception):
    def __init__(
        self,
        code: str,
        message: str,
        status_code: int = status.HTTP_422_UNPROCESSABLE_ENTITY,
        headers: dict[str, str] | None = None,
    ):
        self.code = code
        self.message = message
        self.status_code = status_code
        self.headers = headers
        super().__init__(message)


async def chessmind_exception_handler(request: Request, exc: ChessMindException) -> JSONResponse:
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    logger.warning(
        "application_error",
        code=exc.code,
        message=exc.message,
        status_code=exc.status_code,
        request_id=request_id,
        path=str(request.url),
    )
    return JSONResponse(
        status_code=exc.status_code,
        content=ErrorResponse(
            error=ErrorDetail(
                code=exc.code,
                message=exc.message,
                request_id=request_id,
            )
        ).model_dump(),
        headers=exc.headers,
    )


async def validation_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    logger.warning(
        "validation_error",
        error=str(exc),
        request_id=request_id,
        path=str(request.url),
    )
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content=ErrorResponse(
            error=ErrorDetail(
                code="VALIDATION_ERROR",
                message=str(exc),
                request_id=request_id,
            )
        ).model_dump(),
    )


async def internal_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    logger.exception(
        "internal_error",
        error=str(exc),
        request_id=request_id,
        path=str(request.url),
    )
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content=ErrorResponse(
            error=ErrorDetail(
                code="INTERNAL_ERROR",
                message="An unexpected error occurred",
                request_id=request_id,
            )
        ).model_dump(),
    )


# Common error codes
class ErrorCodes:
    INVALID_EMAIL = "INVALID_EMAIL"
    INVALID_CREDENTIALS = "INVALID_CREDENTIALS"
    UNAUTHENTICATED = "UNAUTHENTICATED"
    FORBIDDEN = "FORBIDDEN"
    NOT_FOUND = "NOT_FOUND"
    INVALID_UPLOAD = "INVALID_UPLOAD"
    FILE_TOO_LARGE = "FILE_TOO_LARGE"
    INVALID_ENCODING = "INVALID_ENCODING"
    MULTIPLE_GAMES = "MULTIPLE_GAMES"
    UNSUPPORTED_VARIANT = "UNSUPPORTED_VARIANT"
    ZERO_MOVE_GAME = "ZERO_MOVE_GAME"
    INVALID_PGN = "INVALID_PGN"
    SOURCE_UNAVAILABLE = "SOURCE_UNAVAILABLE"
    IMPORT_FAILED = "IMPORT_FAILED"
    INVALID_REQUEST = "INVALID_REQUEST"
    VALIDATION_ERROR = "VALIDATION_ERROR"
    INTERNAL_ERROR = "INTERNAL_ERROR"
    MOCK_ENGINE_CRASH = "MOCK_ENGINE_CRASH"
    ALREADY_LINKED = "ALREADY_LINKED"
    USER_NOT_FOUND = "USER_NOT_FOUND"
    INVALID_USERNAME = "INVALID_USERNAME"
    RATE_LIMITED = "RATE_LIMITED"
    PLATFORM_UNAVAILABLE = "PLATFORM_UNAVAILABLE"
    INVALID_RANGE = "INVALID_RANGE"
    SYNC_IN_PROGRESS = "SYNC_IN_PROGRESS"


_STATUS_ERROR_CODES: dict[int, str] = {
    status.HTTP_401_UNAUTHORIZED: ErrorCodes.UNAUTHENTICATED,
    status.HTTP_403_FORBIDDEN: ErrorCodes.FORBIDDEN,
    status.HTTP_404_NOT_FOUND: ErrorCodes.NOT_FOUND,
    status.HTTP_422_UNPROCESSABLE_ENTITY: ErrorCodes.VALIDATION_ERROR,
}


async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    """Render Starlette/FastAPI HTTP errors in the contract error envelope."""
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    code = _STATUS_ERROR_CODES.get(exc.status_code, f"HTTP_{exc.status_code}")
    detail = exc.detail
    message = detail if isinstance(detail, str) else str(detail)
    logger.warning(
        "http_error",
        code=code,
        message=message,
        status_code=exc.status_code,
        request_id=request_id,
        path=str(request.url),
    )
    return JSONResponse(
        status_code=exc.status_code,
        content=ErrorResponse(
            error=ErrorDetail(code=code, message=message, request_id=request_id)
        ).model_dump(),
        headers=exc.headers,
    )


async def request_validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Render request validation failures in the contract error envelope."""
    request_id = getattr(request.state, "request_id", str(uuid.uuid4()))
    errors = exc.errors()
    # Mock parity: the frontend MSW handlers return INVALID_EMAIL /
    # INVALID_CREDENTIALS (with fixed messages) for auth field errors, so the
    # real backend must produce the codes and messages the UI expects.
    code = ErrorCodes.VALIDATION_ERROR
    message = ""
    for err in errors:
        loc = err.get("loc", ())
        if (
            request.url.path.endswith("/integrations/accounts")
            and request.method == "POST"
            and "username" in loc
        ):
            code = ErrorCodes.INVALID_USERNAME
            message = (
                "Username must be 2-30 characters using only letters, numbers, underscores, "
                "or hyphens."
            )
            break
        if loc and loc[-1] == "password":
            code = ErrorCodes.INVALID_CREDENTIALS
            message = "Password must contain at least 8 characters."
            break
        if loc and loc[-1] == "email":
            code = ErrorCodes.INVALID_EMAIL
            message = "Enter a valid email address."
            break
    if not message:
        message = "; ".join(
            f"{'.'.join(str(part) for part in err.get('loc', ()))}: {err.get('msg', '')}"
            for err in errors[:3]
        ) or "Validation error"
    logger.warning(
        "validation_error",
        error=message,
        request_id=request_id,
        path=str(request.url),
    )
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
        content=ErrorResponse(
            error=ErrorDetail(
                code=code,
                message=message,
                request_id=request_id,
            )
        ).model_dump(),
    )
