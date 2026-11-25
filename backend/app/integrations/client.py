"""Base platform client interface and exceptions."""

import asyncio
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import AsyncIterator, Literal, Optional
from urllib.parse import quote

import httpx


class IntegrationError(Exception):
    """Base exception for integration errors."""
    def __init__(self, code: str, message: str, status: int = 502):
        super().__init__(message)
        self.code = code
        self.status = status


class UserNotFound(IntegrationError):
    """Platform user not found (404)."""
    def __init__(self, username: str):
        super().__init__("USER_NOT_FOUND", f"User '{username}' not found on platform", 404)


class RateLimited(IntegrationError):
    """Rate limited by platform (429)."""
    def __init__(self, retry_after: int):
        super().__init__("RATE_LIMITED", f"Rate limited, retry after {retry_after}s", 429)
        self.retry_after = retry_after


class PlatformUnavailable(IntegrationError):
    """Platform API unavailable (502)."""
    def __init__(self, message: str = "Platform API unavailable"):
        super().__init__("PLATFORM_UNAVAILABLE", message, 502)


class InvalidResponse(IntegrationError):
    """Invalid response from platform (502)."""
    def __init__(self, message: str):
        super().__init__("INVALID_RESPONSE", message, 502)


class InvalidUsername(IntegrationError):
    """Invalid username format (422)."""
    def __init__(self, message: str):
        super().__init__("INVALID_USERNAME", message, 422)


@dataclass(frozen=True)
class PlatformProfile:
    """Normalized platform profile."""
    platform: Literal["chess_com", "lichess"]
    platform_user_id: str
    username: str
    display_name: Optional[str]
    country: Optional[str]
    avatar_url: Optional[str]
    title: Optional[str]
    join_date: Optional[datetime]
    last_online: Optional[datetime]
    counts: dict  # {"rated": int, "total": int}


@dataclass(frozen=True)
class PlatformRatings:
    """Normalized ratings by time class."""
    ratings: dict  # key: time_class, value: {"rating": int, "best": Optional[int], "record": {"win": int, "loss": int, "draw": int}, "provisional": Optional[bool], "games": Optional[int]}


@dataclass(frozen=True)
class PlatformGame:
    """Normalized game from platform."""
    platform_game_id: str
    url: str
    time_control: str
    time_class: Literal["bullet", "blitz", "rapid", "daily", "classical"]
    rated: bool
    result: Literal["win", "loss", "draw"]
    colour: Literal["white", "black"]
    opponent_name: str
    opponent_rating: Optional[int]
    played_at: datetime
    opening: Optional[str]
    eco: Optional[str]
    termination: Optional[str]
    pgn: str = ""


TimeClass = Literal["bullet", "blitz", "rapid", "daily", "classical"]
Result = Literal["win", "loss", "draw"]
Colour = Literal["white", "black"]


class PlatformClient(ABC):
    """Abstract base class for platform clients."""

    # Platform name for identification
    platform_name: str

    # Base URL for the platform API
    base_url: str

    # Maximum games per import
    MAX_GAMES_PER_IMPORT = 500

    # Maximum archive months to fetch
    MAX_ARCHIVE_MONTHS = 12

    def __init__(self, http_client: httpx.AsyncClient, contact_email: str):
        self.client = http_client
        self.contact_email = contact_email
        self._last_request_time = 0.0

    @property
    @abstractmethod
    def platform(self) -> Literal["chess_com", "lichess"]:
        """Platform identifier."""

    def _get_headers(self) -> dict:
        """Get request headers with User-Agent."""
        return {
            "User-Agent": f"ChessMindAI/1.0 (+{self.contact_email})",
            "Accept": "application/json",
        }

    async def _request_with_retry(
        self,
        method: str,
        url: str,
        *,
        headers: Optional[dict] = None,
        params: Optional[dict] = None,
        accept: Optional[str] = None,
    ) -> httpx.Response:
        """Make HTTP request with retries and rate limit handling."""
        request_headers = self._get_headers()
        if headers:
            request_headers.update(headers)
        if accept:
            request_headers["Accept"] = accept

        max_retries = 3
        base_delay = 1.0

        for attempt in range(max_retries):
            # Simple rate limiting: ensure at least 100ms between requests
            elapsed = time.monotonic() - self._last_request_time
            if elapsed < 0.1:
                await asyncio.sleep(0.1 - elapsed)

            self._last_request_time = time.monotonic()

            try:
                response = await self.client.request(
                    method,
                    url,
                    headers=request_headers,
                    params=params,
                    timeout=30.0,
                )

                if response.status_code == 429:
                    retry_after = int(response.headers.get("Retry-After", "60"))
                    if attempt < max_retries - 1:
                        await asyncio.sleep(retry_after)
                        continue
                    raise RateLimited(retry_after)

                if response.status_code == 404:
                    raise UserNotFound("")

                if response.status_code >= 500:
                    if attempt < max_retries - 1:
                        await asyncio.sleep(base_delay * (2 ** attempt))
                        continue
                    raise PlatformUnavailable(f"Platform returned {response.status_code}")

                response.raise_for_status()
                return response

            except httpx.TimeoutException:
                if attempt < max_retries - 1:
                    await asyncio.sleep(base_delay * (2 ** attempt))
                    continue
                raise PlatformUnavailable("Request timeout")

            except httpx.NetworkError as e:
                if attempt < max_retries - 1:
                    await asyncio.sleep(base_delay * (2 ** attempt))
                    continue
                raise PlatformUnavailable(f"Network error: {e}")

        raise PlatformUnavailable("Max retries exceeded")

    @abstractmethod
    async def get_profile(self, username: str) -> PlatformProfile:
        """Fetch user profile."""

    @abstractmethod
    async def get_ratings(self, username: str) -> PlatformRatings:
        """Fetch user ratings by time class."""

    @abstractmethod
    def iter_games(
        self,
        username: str,
        *,
        since: Optional[datetime] = None,
        until: Optional[datetime] = None,
        max_games: int = 500,
        time_class: Optional[TimeClass] = None,
        rated: Optional[bool] = None,
    ) -> AsyncIterator[PlatformGame]:
        """Iterate over user's games with filters."""

    def _normalize_time_class(self, raw: str) -> TimeClass:
        """Normalize platform-specific time class to internal enum."""
        raw_lower = raw.lower()
        if raw_lower in ("bullet", "ultrabullet"):
            return "bullet"
        if raw_lower in ("blitz",):
            return "blitz"
        if raw_lower in ("rapid",):
            return "rapid"
        if raw_lower in ("daily", "correspondence"):
            return "daily"
        if raw_lower in ("classical",):
            return "classical"
        return "rapid"

    def _normalize_result(self, result: str, colour: Colour) -> Literal["win", "loss", "draw"]:
        """Normalize game result from platform format."""
        result_lower = result.lower()
        if result_lower in ("win", "won", "1-0", "0-1"):
            if (result_lower in ("1-0", "win") and colour == "white") or (
                result_lower in ("0-1", "loss") and colour == "black"
            ):
                return "win"
            return "loss"
        if result_lower in ("draw", "1/2-1/2", "stalemate"):
            return "draw"
        return "draw"

    def _normalize_colour(self, colour: str) -> Colour:
        """Normalize colour to white/black."""
        colour_lower = colour.lower()
        if colour_lower in ("white", "w"):
            return "white"
        if colour_lower in ("black", "b"):
            return "black"
        raise ValueError(f"Unknown colour: {colour}")

    def _parse_datetime(self, value: str | int) -> datetime:
        """Parse datetime from various formats."""
        if isinstance(value, int):
            # Unix timestamp (seconds or milliseconds)
            ts: float = float(value)
            if ts > 1e12:
                ts = ts / 1000
            return datetime.fromtimestamp(ts, tz=timezone.utc)
        # ISO format
        return datetime.fromisoformat(value.replace("Z", "+00:00"))