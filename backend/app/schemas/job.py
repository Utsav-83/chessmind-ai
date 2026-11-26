"""Job response schema shared by analysis and puzzle operations."""

import uuid

from pydantic import BaseModel


class JobResponse(BaseModel):
    id: uuid.UUID
    game_id: uuid.UUID | None
    integration_account_id: uuid.UUID | None = None
    user_id: uuid.UUID
    status: str
    progress: float
    job_type: str
    settings_json: dict
    engine_name: str | None = None
    engine_version: str | None = None
    depth: int | None = None
    time_limit_ms: int | None = None
    multipv: int | None = None
    error: str | None = None
    created_at: str
    started_at: str | None = None
    finished_at: str | None = None
