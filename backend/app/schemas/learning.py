"""Response schemas for learning profile and progress endpoints (FR-14–FR-16)."""

import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel

from app.models.puzzle_attempt import AttemptStatus


class RecommendationResponse(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    puzzle_id: uuid.UUID | None
    theme: str
    reason: str
    priority: int
    status: Literal["pending", "in_progress", "completed", "dismissed"]


class ThemeStatistics(BaseModel):
    game_errors: int
    puzzle_attempts: int
    puzzle_failures: int
    evidence_count: int
    weighted_evidence: float


class LearningProfileResponse(BaseModel):
    user_id: uuid.UUID
    theme_stats_json: dict[str, ThemeStatistics]
    confidence_json: dict[str, float]
    updated_at: datetime
    recommendations: list[RecommendationResponse]


class LearningPuzzleHistoryItem(BaseModel):
    id: uuid.UUID
    puzzle_id: uuid.UUID
    theme: str
    status: AttemptStatus
    is_correct: bool
    hints_used: int
    duration_ms: int | None
    attempted_at: datetime


class LearningThemeTrend(BaseModel):
    theme: str
    evidence_count: int
    weighted_evidence: float
    confidence: float
    meets_recommendation_threshold: bool


class CompletedActivities(BaseModel):
    analyzed_games: int
    solved_puzzles: int
    total: int


class LearningProgressResponse(BaseModel):
    user_id: uuid.UUID
    puzzle_history: list[LearningPuzzleHistoryItem]
    theme_trends: list[LearningThemeTrend]
    excluded_games_without_user_color: int
    completed_activities: CompletedActivities
