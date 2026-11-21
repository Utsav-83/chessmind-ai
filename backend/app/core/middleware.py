from collections.abc import Awaitable, Callable

from fastapi import Request, Response, status
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.core.config import get_settings
from app.core.logging import get_request_id

settings = get_settings()

# HTTP methods that mutate state
MUTATING_METHODS = {"POST", "PUT", "PATCH", "DELETE"}

# Allowed origins for mutating requests
ALLOWED_ORIGINS: set[str] = {
    "http://localhost:3000",
    "http://127.0.0.1:3000",
}


class OriginCheckMiddleware(BaseHTTPMiddleware):
    """Check Origin header on mutating requests to prevent CSRF."""

    async def dispatch(
        self, request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        # Only check mutating methods
        if request.method not in MUTATING_METHODS:
            return await call_next(request)

        # Skip for health check
        if request.url.path.endswith("/health"):
            return await call_next(request)

        origin = request.headers.get("origin")

        # In development, be more lenient
        if settings.DEBUG:
            if not origin:
                return await call_next(request)
            # Allow any localhost origin in dev
            if origin.startswith("http://localhost:") or origin.startswith("http://127.0.0.1:"):
                return await call_next(request)

        # In production, enforce allowed origins. The response is returned
        # directly: this middleware runs outside the exception-handler stack,
        # so raising would surface as a 500 instead of the contract envelope.
        if not origin or origin not in ALLOWED_ORIGINS:
            return JSONResponse(
                status_code=status.HTTP_403_FORBIDDEN,
                content={
                    "error": {
                        "code": "FORBIDDEN",
                        "message": "Origin not allowed",
                        "request_id": get_request_id(),
                    }
                },
            )

        return await call_next(request)
