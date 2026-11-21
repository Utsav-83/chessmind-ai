from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.database import get_db
from app.core.logging import get_logger
from app.schemas.health import HealthResponse

router = APIRouter(tags=["health"])
logger = get_logger(__name__)
settings = get_settings()


@router.get("/health", response_model=HealthResponse, operation_id="health")
async def health_check(db: AsyncSession = Depends(get_db)) -> HealthResponse:
    """
    Check service health including database connectivity.
    """
    db_status = "ok"
    try:
        await db.execute(text("SELECT 1"))
    except Exception as e:
        logger.error("health_check_database_failed", error=str(e))
        db_status = "error"

    return HealthResponse(
        status="ok" if db_status == "ok" else "degraded",
        database=db_status,
        worker_heartbeat_age_seconds=None,  # Will be populated when worker exists
    )
