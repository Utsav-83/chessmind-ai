import uuid
from datetime import date, datetime

from pydantic import BaseModel


class MoveResponse(BaseModel):
    ply: int
    san: str
    uci: str
    fen_before: str
    fen_after: str


class GameUploadResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    source_type: str
    source_name: str | None = None
    source_url: str | None = None
    players: dict
    event: str | None = None
    played_at: date | None = None
    round: str | None = None
    result: str | None = None
    user_color: str | None = None
    pgn_text: str
    moves: list[MoveResponse]
    created_at: datetime


class GameListResponse(BaseModel):
    id: uuid.UUID
    source_type: str
    source_name: str | None = None
    source_url: str | None = None
    players: dict
    event: str | None = None
    played_at: date | None = None
    round: str | None = None
    result: str | None = None
    user_color: str | None = None
    pgn_text: str
    moves: list[MoveResponse]
    created_at: datetime


class PageMeta(BaseModel):
    page: int
    page_size: int
    total: int


class GamePageResponse(BaseModel):
    items: list[GameListResponse]
    pagination: PageMeta
