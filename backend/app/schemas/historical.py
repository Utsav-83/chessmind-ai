from datetime import date
from typing import Literal
from uuid import UUID

from pydantic import BaseModel


class HistoricalSearchRequest(BaseModel):
    white: str
    black: str
    event: str | None = None
    year: int | None = None
    played_at: date | None = None
    round: str | None = None
    result: str | None = None
    color: Literal["white", "black"] | None = None


class HistoricalCandidateResponse(BaseModel):
    id: UUID
    source_name: str
    source_ref: str
    white: str
    black: str
    event: str | None
    played_at: date | None
    round: str | None
    result: str | None
    pgn_ref: str

    model_config = {"from_attributes": True}
