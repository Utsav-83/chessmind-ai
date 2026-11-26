"""Puzzle endpoint request and response models."""

import uuid
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.job import JobResponse


class PuzzleResponse(BaseModel):
    id: uuid.UUID
    source_game_id: uuid.UUID | None = None
    source_position_id: uuid.UUID | None = None
    owner_user_id: uuid.UUID | None = None
    fen: str
    side_to_move: Literal["white", "black"]
    theme: str
    difficulty: Literal["easy", "medium", "hard"]
    verification_status: Literal["verified"]
    mock: bool = False


class PuzzleGenerationResponse(BaseModel):
    candidate_count: int = Field(ge=0)
    jobs: list[JobResponse]


class PuzzleHintResponse(BaseModel):
    hint: str
    hints_used: int = Field(ge=0)
    hint_level: Literal["theme", "from_square"]


class PuzzleAttemptRequest(BaseModel):
    submitted_moves: list[str] = Field(max_length=6)
    hints_used: int = Field(default=0, ge=0)
    duration_ms: int | None = Field(default=None, ge=0)
    give_up: bool = False


class PuzzleAttemptResponse(BaseModel):
    id: uuid.UUID
    puzzle_id: uuid.UUID
    submitted_moves: list[str]
    is_correct: bool
    hints_used: int
    duration_ms: int | None
    attempted_at: str
    status: Literal["incorrect", "in_progress", "correct", "gave_up"]
    engine_reply: str | None = None
    solution_json: dict[str, object] | None = None


class GeneratePuzzleRequest(BaseModel):
    theme: str | None = None
