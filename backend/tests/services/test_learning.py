"""Evidence aggregation acceptance tests for P13 (FR-14, FR-15, FR-16)."""

import uuid
from datetime import UTC, datetime, timedelta

import chess
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.analysis_job import AnalysisJob, JobStatus, JobType
from app.models.game import Game, SourceType, UserColor
from app.models.position_analysis import Label, PositionAnalysis
from app.models.puzzle import Difficulty, Puzzle, SideToMove, VerificationStatus
from app.models.puzzle_attempt import AttemptStatus, PuzzleAttempt
from app.models.recommendation import Recommendation, RecommendationStatus
from app.models.user import User
from app.services.learning import LearningEvidenceService
from app.services.learning_recommendations import LearningRecommendationService
from app.services.puzzle import primary_theme


def test_FR_14_recency_weight_halves_for_each_thirty_day_period() -> None:
    now = datetime(2026, 11, 27, tzinfo=UTC)
    assert LearningEvidenceService._recency_weight(now, now) == pytest.approx(1.0)
    assert LearningEvidenceService._recency_weight(
        now - timedelta(days=30), now
    ) == pytest.approx(0.5)
    assert LearningEvidenceService._recency_weight(
        now - timedelta(days=60), now
    ) == pytest.approx(0.25)


async def _new_user(db_session: AsyncSession) -> User:
    user = User(
        email=f"learning-{uuid.uuid4().hex}@example.com",
        password_hash="test-hash",
    )
    db_session.add(user)
    await db_session.flush()
    return user


async def _new_game(
    db_session: AsyncSession,
    user: User,
    *,
    user_color: UserColor | None,
    created_at: datetime,
) -> Game:
    game = Game(
        user_id=user.id,
        source_type=SourceType.UPLOAD,
        players={"white": "White", "black": "Black"},
        pgn_text="1. e4 e5 *",
        user_color=user_color,
        created_at=created_at,
    )
    db_session.add(game)
    await db_session.flush()
    return game


def _mistake(game: Game, *, ply: int, fen: str, move: str) -> PositionAnalysis:
    return PositionAnalysis(
        game_id=game.id,
        ply=ply,
        fen=fen,
        played_move=move,
        eval_before_cp=0,
        eval_after_cp=-300,
        eval_loss=20.0,
        best_move="e2e4",
        pv=["e2e4"],
        depth=16,
        nodes=1000,
        label=Label.BLUNDER,
        is_critical=True,
    )


@pytest.mark.asyncio
async def test_FR_14_learning_evidence_counts_only_users_moves_and_counts_unknown_games(
    db_session: AsyncSession,
) -> None:
    now = datetime(2026, 11, 27, tzinfo=UTC)
    user = await _new_user(db_session)
    own_game = await _new_game(
        db_session, user, user_color=UserColor.WHITE, created_at=now
    )
    unknown_game = await _new_game(
        db_session, user, user_color=None, created_at=now
    )
    db_session.add_all(
        [
            _mistake(
                own_game,
                ply=1,
                fen=chess.Board().fen(),
                move="e2e4",
            ),
            _mistake(
                own_game,
                ply=2,
                fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR b KQkq - 0 1",
                move="e7e5",
            ),
            _mistake(
                unknown_game,
                ply=1,
                fen=chess.Board().fen(),
                move="d2d4",
            ),
        ]
    )
    await db_session.flush()

    profile = await LearningEvidenceService(db_session, clock=lambda: now).build_profile(
        user.id
    )

    assert profile["excluded_games_without_user_color"] == 1
    theme_stats = profile["theme_stats_json"]
    assert isinstance(theme_stats, dict)
    assert sum(stats["game_errors"] for stats in theme_stats.values()) == 1


@pytest.mark.asyncio
async def test_FR_14_learning_evidence_uses_monthly_recency_and_three_sample_confidence(
    db_session: AsyncSession,
) -> None:
    now = datetime(2026, 11, 27, tzinfo=UTC)
    user = await _new_user(db_session)
    for age_days in (0, 30, 60):
        game = await _new_game(
            db_session,
            user,
            user_color=UserColor.WHITE,
            created_at=now - timedelta(days=age_days),
        )
        db_session.add(
            _mistake(game, ply=1, fen=chess.Board().fen(), move="e2e4")
        )
    await db_session.flush()

    profile = await LearningEvidenceService(db_session, clock=lambda: now).build_profile(
        user.id
    )

    trends = profile["theme_trends"]
    assert isinstance(trends, list) and len(trends) == 1
    trend = trends[0]
    assert trend["evidence_count"] == 3
    assert trend["weighted_evidence"] == pytest.approx(1.75)
    assert trend["confidence"] == pytest.approx(3 / 8)
    assert trend["meets_recommendation_threshold"] is True


@pytest.mark.asyncio
async def test_FR_16_learning_progress_contains_history_and_completed_activities_without_accuracy(
    db_session: AsyncSession,
) -> None:
    now = datetime(2026, 11, 27, tzinfo=UTC)
    user = await _new_user(db_session)
    game = await _new_game(
        db_session, user, user_color=UserColor.WHITE, created_at=now
    )
    puzzle = Puzzle(
        fen=chess.Board().fen(),
        side_to_move=SideToMove.WHITE,
        theme="fork",
        difficulty=Difficulty.MEDIUM,
        solution_json={"solver_moves": ["e2e4"], "engine_replies": {}},
        verification_status=VerificationStatus.VERIFIED,
    )
    db_session.add(puzzle)
    await db_session.flush()
    db_session.add_all(
        [
            AnalysisJob(
                game_id=game.id,
                user_id=user.id,
                job_type=JobType.ANALYSIS,
                status=JobStatus.COMPLETED,
            ),
            PuzzleAttempt(
                puzzle_id=puzzle.id,
                user_id=user.id,
                submitted_moves=["e2e4"],
                is_correct=True,
                hints_used=1,
                duration_ms=1200,
                status=AttemptStatus.CORRECT,
                attempted_at=now,
            ),
            PuzzleAttempt(
                puzzle_id=puzzle.id,
                user_id=user.id,
                submitted_moves=["e2e4"],
                is_correct=True,
                hints_used=0,
                duration_ms=900,
                status=AttemptStatus.CORRECT,
                attempted_at=now,
            ),
        ]
    )
    await db_session.flush()

    progress = await LearningEvidenceService(db_session, clock=lambda: now).build_profile(
        user.id
    )

    assert len(progress["puzzle_history"]) == 2
    assert all(item["puzzle_id"] == puzzle.id for item in progress["puzzle_history"])
    assert all(item["status"] == AttemptStatus.CORRECT for item in progress["puzzle_history"])
    assert progress["completed_activities"] == {
        "analyzed_games": 1,
        "solved_puzzles": 1,
        "total": 2,
    }
    assert "accuracy" not in progress
    assert "solution_json" not in progress["puzzle_history"][0]


@pytest.mark.asyncio
async def test_FR_15_recommendation_cites_evidence_and_uses_visible_verified_puzzle(
    db_session: AsyncSession,
) -> None:
    now = datetime(2026, 11, 27, tzinfo=UTC)
    user = await _new_user(db_session)
    other_user = await _new_user(db_session)
    board = chess.Board()
    theme = primary_theme(board)
    for age_days in (0, 30, 60):
        game = await _new_game(
            db_session,
            user,
            user_color=UserColor.WHITE,
            created_at=now - timedelta(days=age_days),
        )
        db_session.add(_mistake(game, ply=1, fen=board.fen(), move="e2e4"))

    visible_puzzle = Puzzle(
        owner_user_id=None,
        fen=board.fen(),
        side_to_move=SideToMove.WHITE,
        theme=theme,
        difficulty=Difficulty.MEDIUM,
        solution_json={"solver_moves": ["e2e4"], "engine_replies": {}},
        verification_status=VerificationStatus.VERIFIED,
    )
    private_puzzle = Puzzle(
        owner_user_id=other_user.id,
        fen=board.fen(),
        side_to_move=SideToMove.WHITE,
        theme=theme,
        difficulty=Difficulty.MEDIUM,
        solution_json={"solver_moves": ["d2d4"], "engine_replies": {}},
        verification_status=VerificationStatus.VERIFIED,
    )
    db_session.add_all([visible_puzzle, private_puzzle])
    await db_session.flush()

    service = LearningRecommendationService(
        db_session, LearningEvidenceService(db_session, clock=lambda: now)
    )
    recommendations = await service.list_for_user(user.id)

    assert len(recommendations) == 1
    recommendation = recommendations[0]
    assert recommendation.theme == theme
    assert recommendation.puzzle_id == visible_puzzle.id
    assert recommendation.status.value == "pending"
    assert "3 own-side game errors" in recommendation.reason
    assert "3 observations" in recommendation.reason


@pytest.mark.asyncio
async def test_FR_15_completed_recommendation_is_not_automatically_reissued(
    db_session: AsyncSession,
) -> None:
    now = datetime(2026, 11, 27, tzinfo=UTC)
    user = await _new_user(db_session)
    board = chess.Board()
    theme = primary_theme(board)
    for age_days in (0, 30, 60):
        game = await _new_game(
            db_session,
            user,
            user_color=UserColor.WHITE,
            created_at=now - timedelta(days=age_days),
        )
        db_session.add(_mistake(game, ply=1, fen=board.fen(), move="e2e4"))
    puzzle = Puzzle(
        fen=board.fen(),
        side_to_move=SideToMove.WHITE,
        theme=theme,
        difficulty=Difficulty.MEDIUM,
        solution_json={"solver_moves": ["e2e4"], "engine_replies": {}},
        verification_status=VerificationStatus.VERIFIED,
    )
    db_session.add(puzzle)
    await db_session.flush()
    completed = Recommendation(
        user_id=user.id,
        puzzle_id=puzzle.id,
        theme=theme,
        reason="Already completed",
        priority=1,
        status=RecommendationStatus.COMPLETED,
    )
    db_session.add(completed)
    await db_session.flush()

    service = LearningRecommendationService(
        db_session, LearningEvidenceService(db_session, clock=lambda: now)
    )
    recommendations = await service.list_for_user(user.id)

    assert len(recommendations) == 1
    assert recommendations[0].id == completed.id
    assert recommendations[0].status == RecommendationStatus.COMPLETED
