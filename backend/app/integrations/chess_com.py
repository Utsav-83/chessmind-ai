"""Chess.com platform client implementation."""

import json
from datetime import datetime, timezone
from typing import AsyncIterator, Literal, Optional
from urllib.parse import quote

import httpx

from app.integrations.client import (
    Colour,
    InvalidUsername,
    PlatformClient,
    PlatformGame,
    PlatformProfile,
    PlatformRatings,
    PlatformUnavailable,
    RateLimited,
    TimeClass,
    UserNotFound,
)


class ChessComClient(PlatformClient):
    """Chess.com public API client."""

    platform_name = "chess_com"
    base_url = "https://api.chess.com/pub"
    platform: Literal["chess_com"] = "chess_com"

    def __init__(self, http_client: httpx.AsyncClient, contact_email: str):
        super().__init__(http_client, contact_email)

    def _username_path(self, username: str) -> str:
        """URL-encode username for path."""
        return quote(username.lower(), safe="")

    def _validate_username(self, username: str) -> bool:
        """Validate Chess.com username format: 3-25 chars, alphanumeric, underscore, hyphen."""
        if not username:
            return False
        if len(username) < 3 or len(username) > 25:
            return False
        return all(c.isalnum() or c in "_-" for c in username)

    async def get_profile(self, username: str) -> PlatformProfile:
        """Fetch Chess.com user profile."""
        if not self._validate_username(username):
            raise InvalidUsername(
                "Chess.com username must be 3-25 characters, alphanumeric, underscore or hyphen"
            )

        url = f"{self.base_url}/player/{self._username_path(username)}"
        response = await self._request_with_retry("GET", url)
        data = response.json()

        return PlatformProfile(
            platform="chess_com",
            platform_user_id=str(data.get("user_id", "")),
            username=data.get("username", username),
            display_name=data.get("name"),
            country=data.get("country"),
            avatar_url=data.get("avatar"),
            title=data.get("title"),
            join_date=self._parse_join_date(data.get("joined")),
            last_online=self._parse_last_online(data.get("last_online")),
            counts={
                "rated": data.get("count", {}).get("rated", 0),
                "total": data.get("count", {}).get("all", 0),
            },
        )

    async def get_ratings(self, username: str) -> PlatformRatings:
        """Fetch Chess.com ratings by time class."""
        if not self._validate_username(username):
            raise InvalidUsername(
                "Chess.com username must be 3-25 characters, alphanumeric, underscore or hyphen"
            )

        url = f"{self.base_url}/player/{self._username_path(username)}/stats"
        response = await self._request_with_retry("GET", url)
        data = response.json()

        ratings: dict = {}
        time_class_mapping = {
            "chess_bullet": "bullet",
            "chess_blitz": "blitz",
            "chess_rapid": "rapid",
            "chess_daily": "daily",
        }

        for key, time_class in time_class_mapping.items():
            if key in data:
                cat = data[key]
                if "last" in cat:
                    ratings[time_class] = {
                        "rating": cat["last"].get("rating", 0),
                        "best": cat.get("best", {}).get("rating"),
                        "record": {
                            "win": cat.get("record", {}).get("win", 0),
                            "loss": cat.get("record", {}).get("loss", 0),
                            "draw": cat.get("record", {}).get("draw", 0),
                        },
                        "provisional": None,
                        "games": (
                            cat.get("record", {}).get("win", 0)
                            + cat.get("record", {}).get("loss", 0)
                            + cat.get("record", {}).get("draw", 0)
                        ),
                    }

        return PlatformRatings(ratings=ratings)

    async def iter_games(
        self,
        username: str,
        *,
        since: Optional[datetime] = None,
        until: Optional[datetime] = None,
        max_games: int = 500,
        time_class: Optional[TimeClass] = None,
        rated: Optional[bool] = None,
    ) -> AsyncIterator[PlatformGame]:
        """Iterate over Chess.com games from monthly archives."""
        if not self._validate_username(username):
            raise InvalidUsername(
                "Chess.com username must be 3-25 characters, alphanumeric, underscore or hyphen"
            )

        if since and until and until <= since:
            raise ValueError("until must be after since")

        archives_url = f"{self.base_url}/player/{self._username_path(username)}/games/archives"
        response = await self._request_with_retry("GET", archives_url)
        archives_data = response.json()
        archives = archives_data.get("archives", [])

        filtered_archives = []
        for archive_url in archives:
            try:
                parts = archive_url.rstrip("/").split("/")
                year = int(parts[-2])
                month = int(parts[-1])
                archive_dt = datetime(year, month, 1, tzinfo=timezone.utc)

                if since and archive_dt.replace(day=28) < since:
                    continue
                if until and archive_dt > until:
                    continue

                filtered_archives.append(archive_url)
            except (ValueError, IndexError):
                continue

        filtered_archives = filtered_archives[-self.MAX_ARCHIVE_MONTHS:]

        games_yielded = 0

        for archive_url in filtered_archives:
            if games_yielded >= max_games:
                break

            try:
                archive_response = await self._request_with_retry("GET", archive_url)
                archive_data = archive_response.json()
                games = archive_data.get("games", [])
            except Exception:
                continue

            for game_data in games:
                if games_yielded >= max_games:
                    return

                try:
                    game = self._parse_game(game_data, username)
                    if game is None:
                        continue

                    if time_class and game.time_class != time_class:
                        continue
                    if rated is not None and game.rated != rated:
                        continue
                    if since and game.played_at < since:
                        continue
                    if until and game.played_at > until:
                        continue

                    yield game
                    games_yielded += 1
                except Exception:
                    continue

    def _parse_game(self, game_data: dict, username: str) -> Optional[PlatformGame]:
        """Parse Chess.com game data into normalized PlatformGame."""
        try:
            rules = game_data.get("rules", "").lower()
            if rules != "chess":
                return None

            pgn = game_data.get("pgn")
            if not pgn:
                return None

            url = game_data.get("url", "")
            platform_game_id = url.split("/")[-1] if url else str(game_data.get("game_id", ""))

            time_class = self._normalize_time_class(game_data.get("time_class", "rapid"))
            time_control = game_data.get("time_control", "")

            white = game_data.get("white", {})
            black = game_data.get("black", {})
            white_username = white.get("username", "").lower()
            black_username = black.get("username", "").lower()
            username_lower = username.lower()

            colour: Colour
            if white_username == username_lower:
                colour = "white"
                result = self._parse_chess_com_result(game_data, "white")
            elif black_username == username_lower:
                colour = "black"
                result = self._parse_chess_com_result(game_data, "black")
            else:
                return None

            end_time = game_data.get("end_time")
            played_at = (
                datetime.fromtimestamp(end_time, tz=timezone.utc)
                if end_time
                else datetime.now(timezone.utc)
            )

            return PlatformGame(
                platform_game_id=platform_game_id or str(game_data.get("game_id", "")),
                url=url or f"https://www.chess.com/game/{game_data.get('game_id', '')}",
                time_control=time_control,
                time_class=time_class,
                rated=bool(game_data.get("rated", True)),
                result=result,
                colour=colour,
                opponent_name=(
                    black.get("username", "") if colour == "white" else white.get("username", "")
                ),
                opponent_rating=(
                    black.get("rating") if colour == "white" else white.get("rating")
                ),
                played_at=played_at,
                opening=None,
                eco=None,
                termination=(
                    white.get("result", "") if colour == "white" else black.get("result", "")
                ),
                pgn=pgn,
            )

        except Exception:
            return None

    def _parse_chess_com_result(
        self, game_data: dict, colour: Literal["white", "black"]
    ) -> Literal["win", "loss", "draw"]:
        """Parse game result from Chess.com format for a specific colour."""
        player_data = game_data.get(colour, {})
        result = player_data.get("result", "")

        if result == "win":
            return "win"
        if result in ("checkmated", "resigned", "timeout", "abandoned"):
            return "loss"
        if result in (
            "draw",
            "stalemate",
            "agreed",
            "repetition",
            "insufficient",
            "50move",
            "timevsinsufficient",
        ):
            return "draw"
        return "draw"

    def _parse_join_date(self, joined: Optional[int]) -> Optional[datetime]:
        """Parse join date from Unix timestamp."""
        if joined is None:
            return None
        return datetime.fromtimestamp(joined, tz=timezone.utc)

    def _parse_last_online(self, last_online: Optional[int]) -> Optional[datetime]:
        """Parse last online from Unix timestamp."""
        if last_online is None:
            return None
        return datetime.fromtimestamp(last_online, tz=timezone.utc)
