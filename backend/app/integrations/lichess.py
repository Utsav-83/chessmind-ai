"""Lichess platform client implementation."""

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


class LichessClient(PlatformClient):
    """Lichess.org platform client implementation."""

    platform_name = "lichess"
    base_url = "https://lichess.org/api"
    platform: Literal["lichess"] = "lichess"

    def __init__(
        self, http_client: httpx.AsyncClient, contact_email: str, token: Optional[str] = None
    ):
        super().__init__(http_client, contact_email)
        self.token = token

    def _get_headers(self) -> dict:
        headers = super()._get_headers()
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        return headers

    def _username_path(self, username: str) -> str:
        """URL-encode username for path."""
        return quote(username.lower(), safe="")

    def _validate_username(self, username: str) -> bool:
        """Validate Lichess username format: 2-30 chars, alphanumeric, underscore, hyphen."""
        if not username:
            return False
        if len(username) < 2 or len(username) > 30:
            return False
        return all(c.isalnum() or c in "_-" for c in username)

    async def get_profile(self, username: str) -> PlatformProfile:
        """Fetch Lichess user profile."""
        if not self._validate_username(username):
            raise InvalidUsername(
                "Lichess username must be 2-30 characters, alphanumeric, underscore or hyphen"
            )

        url = f"{self.base_url}/user/{self._username_path(username)}"
        response = await self._request_with_retry("GET", url)
        data = response.json()

        perfs = data.get("perfs", {})

        created_at = data.get("createdAt")
        join_date = None
        if created_at:
            join_date = datetime.fromtimestamp(created_at / 1000, tz=timezone.utc)

        last_online = data.get("seenAt")
        last_online_dt = None
        if last_online:
            last_online_dt = datetime.fromtimestamp(last_online / 1000, tz=timezone.utc)

        counts = data.get("count", {})
        rated_count = sum(p.get("games", 0) for p in perfs.values() if not p.get("prov"))
        total_count = counts.get("all", 0)

        return PlatformProfile(
            platform="lichess",
            platform_user_id=str(data.get("id", "")),
            username=data.get("username", username),
            display_name=data.get("name"),
            country=data.get("profile", {}).get("country"),
            avatar_url=data.get("profile", {}).get("avatar", {}).get("url"),
            title=data.get("title"),
            join_date=join_date,
            last_online=last_online_dt,
            counts={"rated": rated_count, "total": total_count},
        )

    async def get_ratings(self, username: str) -> PlatformRatings:
        """Fetch Lichess ratings by time class from the user profile endpoint."""
        if not self._validate_username(username):
            raise InvalidUsername(
                "Lichess username must be 2-30 characters, alphanumeric, underscore or hyphen"
            )

        url = f"{self.base_url}/user/{self._username_path(username)}"
        response = await self._request_with_retry("GET", url)
        data = response.json()
        perfs = data.get("perfs", {})

        ratings: dict = {}
        time_class_mapping = {
            "ultraBullet": "bullet",
            "bullet": "bullet",
            "blitz": "blitz",
            "rapid": "rapid",
            "classical": "classical",
            "correspondence": "daily",
        }

        for lichess_key, time_class in time_class_mapping.items():
            if lichess_key in perfs:
                cat = perfs[lichess_key]
                if "rating" in cat:
                    ratings[time_class] = {
                        "rating": cat["rating"],
                        "best": cat.get("best", {}).get("rating"),
                        "record": {
                            "win": cat.get("wins", 0),
                            "loss": cat.get("losses", 0),
                            "draw": cat.get("draws", 0),
                        },
                        "provisional": cat.get("prov"),
                        "games": cat.get("games"),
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
        """Iterate over Lichess games via NDJSON stream."""
        if not self._validate_username(username):
            raise InvalidUsername(
                "Lichess username must be 2-30 characters, alphanumeric, underscore or hyphen"
            )

        if since and until and until <= since:
            raise ValueError("until must be after since")

        params: dict[str, str | int] = {
            "max": max_games,
            "pgnInJson": "true",
            "moves": "true",
            "opening": "true",
            "evals": "false",
        }

        if since:
            params["since"] = int(since.timestamp() * 1000)
        if until:
            params["until"] = int(until.timestamp() * 1000)
        if time_class:
            perf_type_map: dict[str, str] = {
                "bullet": "bullet",
                "blitz": "blitz",
                "rapid": "rapid",
                "daily": "correspondence",
                "classical": "classical",
            }
            if time_class in perf_type_map:
                params["perfType"] = perf_type_map[time_class]
        if rated is not None:
            params["rated"] = "true" if rated else "false"

        url = f"{self.base_url}/games/user/{self._username_path(username)}"

        async with self.client.stream(
            "GET", url, params=params, headers=self._get_headers()
        ) as response:
            if response.status_code == 429:
                retry_after = int(response.headers.get("Retry-After", "60"))
                raise RateLimited(retry_after)
            if response.status_code == 404:
                raise UserNotFound(username)
            if response.status_code >= 500:
                raise PlatformUnavailable(f"Lichess API returned {response.status_code}")

            response.raise_for_status()

            games_yielded = 0
            async for line in response.aiter_lines():
                if not line.strip():
                    continue
                try:
                    game_data = json.loads(line)
                    game = self._parse_game(game_data, username)
                    if game is None:
                        continue

                    if time_class and game.time_class != time_class:
                        continue
                    if rated is not None and game.rated != rated:
                        continue

                    yield game
                    games_yielded += 1

                    if games_yielded >= max_games:
                        return

                except Exception:
                    continue

    def _parse_game(self, game_data: dict, username: str) -> Optional[PlatformGame]:
        """Parse Lichess game data into normalized PlatformGame."""
        try:
            variant = game_data.get("variant", "standard")
            if variant != "standard":
                return None

            pgn = game_data.get("pgn")
            if not pgn:
                return None

            game_id = game_data.get("id", "")
            if not game_id:
                return None

            speed = game_data.get("speed", "rapid")
            time_class = self._map_lichess_speed(speed)

            players = game_data.get("players", {})
            white = players.get("white", {})
            black = players.get("black", {})

            white_username = white.get("user", {}).get("name", "").lower()
            black_username = black.get("user", {}).get("name", "").lower()

            colour: Colour
            if white_username == username.lower():
                colour = "white"
                result = self._parse_lichess_result(white.get("result", ""))
            elif black_username == username.lower():
                colour = "black"
                result = self._parse_lichess_result(black.get("result", ""))
            else:
                return None

            created_at = game_data.get("createdAt")
            played_at = (
                datetime.fromtimestamp(created_at / 1000, tz=timezone.utc)
                if created_at
                else datetime.now(timezone.utc)
            )

            opening = None
            eco = None
            if "opening" in game_data and game_data["opening"]:
                opening = game_data["opening"].get("name")
                eco = game_data["opening"].get("eco")

            termination = game_data.get("status", "normal")

            return PlatformGame(
                platform_game_id=game_id,
                url=f"https://lichess.org/{game_id}",
                time_control=self._format_time_control(game_data.get("clock", {})),
                time_class=time_class,
                rated=bool(game_data.get("rated", True)),
                result=result,
                colour=colour,
                opponent_name=(
                    black.get("user", {}).get("name", "")
                    if colour == "white"
                    else white.get("user", {}).get("name", "")
                ),
                opponent_rating=(
                    black.get("rating") if colour == "white" else white.get("rating")
                ),
                played_at=played_at,
                opening=opening,
                eco=eco,
                termination=termination,
                pgn=pgn,
            )

        except Exception:
            return None

    def _map_lichess_speed(
        self, speed: str
    ) -> Literal["bullet", "blitz", "rapid", "daily", "classical"]:
        """Map Lichess speed to our time_class enum."""
        speed_map: dict[str, Literal["bullet", "blitz", "rapid", "daily", "classical"]] = {
            "ultraBullet": "bullet",
            "bullet": "bullet",
            "blitz": "blitz",
            "rapid": "rapid",
            "classical": "classical",
            "correspondence": "daily",
        }
        return speed_map.get(speed, "rapid")

    def _parse_lichess_result(self, result: str) -> Literal["win", "loss", "draw"]:
        """Parse Lichess result string."""
        if result == "win":
            return "win"
        if result in ("loss", "resigned", "timeout", "abandoned"):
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

    def _format_time_control(self, clock: dict) -> str:
        """Format time control from clock object."""
        initial = clock.get("initial", 0)
        increment = clock.get("increment", 0)
        return f"{initial}+{increment}"
