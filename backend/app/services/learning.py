"""Evidence aggregation for the personalized learning profile (FR-14, FR-15)."""

from __future__ import annotations

import uuid
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import TypedDict

import chess
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.analysis_job import AnalysisJob, JobStatus, JobType
from app.models.game import Game, UserColor
from app.models.position_analysis import Label, PositionAnalysis
from app.models.puzzle import Puzzle
from app.models.puzzle_attempt import AttemptStatus, PuzzleAttempt
from app.services.puzzle import primary_theme

Clock = Callable[[], datetime]


class PuzzleHistoryEvidence(TypedDict):
    id: uuid.UUID
    puzzle_id: uuid.UUID
    theme: str
    status: AttemptStatus
    is_correct: bool
    hints_used: int
    duration_ms: int | None
    attempted_at: datetime


class ThemeStats(TypedDict):
    game_errors: int
    puzzle_attempts: int
    puzzle_failures: int
    evidence_count: int
    weighted_evidence: float


class ThemeTrendEvidence(TypedDict):
    theme: str
    evidence_count: int
    weighted_evidence: float
    confidence: float
    meets_recommendation_threshold: bool


class CompletedActivities(TypedDict):
    analyzed_games: int
    solved_puzzles: int
    total: int


class LearningEvidence(TypedDict):
    user_id: uuid.UUID
    theme_stats_json: dict[str, ThemeStats]
    confidence_json: dict[str, float]
    updated_at: datetime
    recommendations: list[dict[str, object]]
    puzzle_history: list[PuzzleHistoryEvidence]
    theme_trends: list[ThemeTrendEvidence]
    excluded_games_without_user_color: int
    completed_activities: CompletedActivities


@dataclass
class _ThemeCounts:
    game_errors: int = 0
    puzzle_attempts: int = 0
    puzzle_failures: int = 0
    weighted_evidence: float = 0.0

    @property
    def evidence_count(self) -> int:
        return self.game_errors + self.puzzle_attempts


class LearningEvidenceService:
    """Build user-scoped theme evidence from own-side mistakes and puzzle play."""

    def __init__(self, session: AsyncSession, clock: Clock | None = None) -> None:
        self.session = session
        self.clock = clock or (lambda: datetime.now(UTC))

    async def build_profile(self, user_id: uuid.UUID) -> LearningEvidence:
        """Aggregate weighted theme evidence without inventing accuracy scores."""
        now = self.clock()
        game_rows = await self.session.execute(
            select(Game.user_color, Game.created_at).where(Game.user_id == user_id)
        )
        games = game_rows.all()
        excluded_games = sum(
            color in (None, UserColor.UNKNOWN) for color, _created_at in games
        )

        theme_counts: dict[str, _ThemeCounts] = defaultdict(_ThemeCounts)
        errors = await self.session.execute(
            select(PositionAnalysis, Game.user_color, Game.played_at, Game.created_at)
            .join(Game, PositionAnalysis.game_id == Game.id)
            .where(
                Game.user_id == user_id,
                PositionAnalysis.played_move.is_not(None),
                PositionAnalysis.label.in_([Label.INACCURACY, Label.MISTAKE, Label.BLUNDER]),
            )
        )
        for position, user_color, played_at, game_created_at in errors.all():
            if user_color not in (UserColor.WHITE, UserColor.BLACK):
                continue
            board = chess.Board(position.fen)
            if board.turn != (user_color == UserColor.WHITE):
                continue

            theme_name: str = primary_theme(board)
            counts = theme_counts[theme_name]
            counts.game_errors += 1
            counts.weighted_evidence += self._game_recency_weight(
                played_at, game_created_at, now
            )

        attempt_rows = await self.session.execute(
            select(PuzzleAttempt, Puzzle.theme)
            .join(Puzzle, PuzzleAttempt.puzzle_id == Puzzle.id)
            .where(PuzzleAttempt.user_id == user_id)
            .order_by(PuzzleAttempt.attempted_at.desc(), PuzzleAttempt.id)
        )
        puzzle_history: list[PuzzleHistoryEvidence] = []
        solved_puzzle_ids: set[uuid.UUID] = set()
        for attempt, theme_name in attempt_rows.all():
            counts = theme_counts[theme_name]
            counts.puzzle_attempts += 1
            if attempt.status == AttemptStatus.CORRECT:
                solved_puzzle_ids.add(attempt.puzzle_id)
            else:
                counts.puzzle_failures += 1
            counts.weighted_evidence += self._recency_weight(attempt.attempted_at, now)
            puzzle_history.append(
                {
                    "id": attempt.id,
                    "puzzle_id": attempt.puzzle_id,
                    "theme": theme_name,
                    "status": attempt.status,
                    "is_correct": attempt.is_correct,
                    "hints_used": attempt.hints_used,
                    "duration_ms": attempt.duration_ms,
                    "attempted_at": attempt.attempted_at,
                }
            )

        analyzed_games_query = await self.session.execute(
            select(func.count(func.distinct(AnalysisJob.game_id))).where(
                AnalysisJob.user_id == user_id,
                AnalysisJob.job_type == JobType.ANALYSIS,
                AnalysisJob.status == JobStatus.COMPLETED,
            )
        )
        analyzed_games = analyzed_games_query.scalar_one()
        theme_stats: dict[str, ThemeStats] = {}
        confidence: dict[str, float] = {}
        theme_trends: list[ThemeTrendEvidence] = []
        for theme, counts in sorted(theme_counts.items()):
            evidence_count = counts.evidence_count
            theme_confidence = evidence_count / (evidence_count + 5)
            confidence[theme] = theme_confidence
            theme_stats[theme] = {
                "game_errors": counts.game_errors,
                "puzzle_attempts": counts.puzzle_attempts,
                "puzzle_failures": counts.puzzle_failures,
                "evidence_count": evidence_count,
                "weighted_evidence": counts.weighted_evidence,
            }
            theme_trends.append(
                {
                    "theme": theme,
                    "evidence_count": evidence_count,
                    "weighted_evidence": counts.weighted_evidence,
                    "confidence": theme_confidence,
                    "meets_recommendation_threshold": evidence_count >= 3,
                }
            )

        completed_activities: CompletedActivities = {
            "analyzed_games": analyzed_games,
            "solved_puzzles": len(solved_puzzle_ids),
            "total": analyzed_games + len(solved_puzzle_ids),
        }
        return {
            "user_id": user_id,
            "theme_stats_json": theme_stats,
            "confidence_json": confidence,
            "updated_at": now,
            "recommendations": [],
            "puzzle_history": puzzle_history,
            "theme_trends": theme_trends,
            "excluded_games_without_user_color": excluded_games,
            "completed_activities": completed_activities,
        }

    @staticmethod
    def _recency_weight(created_at: datetime, now: datetime) -> float:
        age_days = max(0.0, (now - created_at).total_seconds() / 86_400)
        return float(0.5 ** (age_days / 30))

    @classmethod
    def _game_recency_weight(
        cls, played_at: date | None, created_at: datetime, now: datetime
    ) -> float:
        evidence_at = (
            datetime.combine(played_at, datetime.min.time(), tzinfo=UTC)
            if played_at is not None
            else created_at
        )
        return cls._recency_weight(evidence_at, now)
