# API v1 package
from app.api.v1.analysis import router as analysis_router
from app.api.v1.auth import router as auth_router
from app.api.v1.coach import router as coach_router
from app.api.v1.explanations import router as explanations_router
from app.api.v1.games import router as games_router
from app.api.v1.health import router as health_router
from app.api.v1.learning import router as learning_router
from app.api.v1.users import router as users_router

__all__ = [
    "auth_router",
    "health_router",
    "users_router",
    "games_router",
    "analysis_router",
    "explanations_router",
    "coach_router",
    "learning_router",
]
