
from pydantic import BaseModel


class HealthResponse(BaseModel):
    status: str
    database: str
    worker_heartbeat_age_seconds: float | None = None
