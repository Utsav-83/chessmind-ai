from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware

from app.api.v1.analysis import jobs_router as analysis_jobs_router
from app.api.v1.analysis import router as analysis_router
from app.api.v1.auth import router as auth_router
from app.api.v1.coach import router as coach_router
from app.api.v1.explanations import retry_router as explanations_retry_router
from app.api.v1.explanations import router as explanations_router
from app.api.v1.games import router as games_router
from app.api.v1.health import router as health_router
from app.api.v1.historical import router as historical_router
from app.api.v1.integrations import router as integrations_router
from app.api.v1.learning import router as learning_router
from app.api.v1.puzzles import games_router as puzzle_games_router
from app.api.v1.puzzles import router as puzzles_router
from app.api.v1.users import router as users_router
from app.core.config import DEFAULT_SECRET_KEY, get_settings
from app.core.database import close_db, init_db
from app.core.exceptions import (
    ChessMindException,
    chessmind_exception_handler,
    http_exception_handler,
    internal_exception_handler,
    request_validation_handler,
    validation_exception_handler,
)
from app.core.logging import get_logger, get_request_id, set_request_id, setup_logging
from app.core.middleware import OriginCheckMiddleware

settings = get_settings()
logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # Fail fast: never serve with DEBUG=false while signing session cookies
    # with the repository-default secret (forgable HS256 tokens).
    if not settings.DEBUG and settings.SECRET_KEY == DEFAULT_SECRET_KEY:
        raise RuntimeError(
            "SECRET_KEY is still the repository default while DEBUG=false; "
            "set a unique SECRET_KEY before running with DEBUG=false"
        )
    setup_logging()
    logger.info("application_startup", version=settings.APP_VERSION)
    if settings.DEV_CREATE_SCHEMA_ON_STARTUP:
        await init_db()
    yield
    logger.info("application_shutdown")
    await close_db()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan,
    docs_url="/docs" if settings.DEBUG else None,
    redoc_url="/redoc" if settings.DEBUG else None,
)

# Starlette add_middleware prepends: last added is outermost.
# Order must be RequestID → CORS → OriginCheck so OriginCheck's own 403
# (returned without call_next) still passes through CORSMiddleware and
# carries Access-Control-Allow-Origin — otherwise the browser reports
# "Failed to fetch" instead of the contract error envelope.
app.add_middleware(OriginCheckMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Request ID middleware
class RequestIDMiddleware(BaseHTTPMiddleware):
    async def dispatch(
        self, request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        request_id = request.headers.get("X-Request-ID", get_request_id())
        set_request_id(request_id)
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        return response


app.add_middleware(RequestIDMiddleware)

# Exception handlers (contract error envelope)
app.add_exception_handler(StarletteHTTPException, http_exception_handler)  # type: ignore[arg-type]
app.add_exception_handler(RequestValidationError, request_validation_handler)  # type: ignore[arg-type]
app.add_exception_handler(ChessMindException, chessmind_exception_handler)  # type: ignore[arg-type]
app.add_exception_handler(ValueError, validation_exception_handler)  # type: ignore[arg-type]
app.add_exception_handler(Exception, internal_exception_handler)  # type: ignore[arg-type]

# Include routers
app.include_router(health_router, prefix=settings.API_PREFIX)
app.include_router(auth_router, prefix=settings.API_PREFIX)
app.include_router(users_router, prefix=settings.API_PREFIX)
app.include_router(games_router, prefix=settings.API_PREFIX)
app.include_router(historical_router, prefix=settings.API_PREFIX)
app.include_router(integrations_router, prefix=settings.API_PREFIX)
app.include_router(analysis_router, prefix=settings.API_PREFIX)
app.include_router(analysis_jobs_router, prefix=settings.API_PREFIX)
app.include_router(explanations_router, prefix=settings.API_PREFIX)
app.include_router(explanations_retry_router, prefix=settings.API_PREFIX)
app.include_router(coach_router, prefix=settings.API_PREFIX)
app.include_router(puzzles_router, prefix=settings.API_PREFIX)
app.include_router(puzzle_games_router, prefix=settings.API_PREFIX)
app.include_router(learning_router, prefix=settings.API_PREFIX)


@app.get("/")
async def root() -> dict[str, str]:
    return {"name": settings.APP_NAME, "version": settings.APP_VERSION}
