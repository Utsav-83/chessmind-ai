import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.game import PageMeta


class IntegrationConnectRequest(BaseModel):
    platform: Literal["chess_com", "lichess"]
    username: str = Field(min_length=2, max_length=30, pattern=r"^[A-Za-z0-9_-]+$")


class IntegrationSyncFilters(BaseModel):
    time_class: Literal["bullet", "blitz", "rapid", "daily", "classical"] | None = None
    rated: bool | None = None


class IntegrationSyncRequest(BaseModel):
    max_games: int = Field(default=100, ge=1, le=500)
    since: datetime | None = None
    until: datetime | None = None
    filters: IntegrationSyncFilters = Field(default_factory=IntegrationSyncFilters)


class IntegrationProfileCounts(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rated: int | None = None
    total: int | None = None


class IntegrationRatingRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")

    win: int | None = None
    loss: int | None = None
    draw: int | None = None


class IntegrationRating(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rating: int
    best: int | None = None
    record: IntegrationRatingRecord | None = None
    provisional: bool | None = None
    games: int | None = None


class IntegrationProfile(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str | None
    country: str | None
    avatar_url: str | None
    title: str | None
    join_date: date | None
    last_online: datetime | None
    counts: IntegrationProfileCounts

    @field_validator("counts", mode="before")
    @classmethod
    def trim_counts(cls, value: object) -> object:
        if isinstance(value, dict):
            return {key: value.get(key) for key in ("rated", "total")}
        return value


class IntegrationAccount(BaseModel):
    model_config = ConfigDict(from_attributes=True, extra="forbid")

    id: uuid.UUID
    platform: Literal["chess_com", "lichess"]
    username: str
    platform_user_id: str
    profile: IntegrationProfile
    ratings: dict[
        Literal["bullet", "blitz", "rapid", "daily", "classical"], IntegrationRating
    ]
    sync_status: Literal["idle", "syncing", "completed", "failed"]
    sync_error_code: Literal[
        "USER_NOT_FOUND", "RATE_LIMITED", "PLATFORM_UNAVAILABLE", "INVALID_RESPONSE", "INTERNAL"
    ] | None
    imported_count: int
    created_at: datetime
    last_synced_at: datetime | None
    ownership_verified: bool

    @field_validator("profile", mode="before")
    @classmethod
    def trim_profile(cls, value: object) -> object:
        fields = (
            "display_name",
            "country",
            "avatar_url",
            "title",
            "join_date",
            "last_online",
            "counts",
        )
        if isinstance(value, dict):
            return {key: value.get(key) for key in fields}
        return value

    @field_validator("sync_error_code", mode="before")
    @classmethod
    def uppercase_sync_error_code(cls, value: object) -> object:
        if isinstance(value, str):
            return value.upper()
        return value


class IntegrationOpponent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str
    rating: int | None


class IntegrationGame(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: uuid.UUID
    game_id: uuid.UUID
    platform_game_id: str
    url: str
    time_control: str
    time_class: Literal["bullet", "blitz", "rapid", "daily", "classical"]
    rated: bool
    result: Literal["win", "loss", "draw"]
    colour: Literal["white", "black"]
    opponent: IntegrationOpponent
    played_at: datetime
    opening: str | None = None
    eco: str | None = None
    termination: str | None = None


class IntegrationAccountPage(BaseModel):
    items: list[IntegrationAccount]
    pagination: PageMeta


class IntegrationGamePage(BaseModel):
    items: list[IntegrationGame]
    pagination: PageMeta
