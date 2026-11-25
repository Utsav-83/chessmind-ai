"""Integration tests for job queue and analysis service."""

import asyncio
import uuid
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.analysis_job import AnalysisJob, JobStatus, JobType
from app.models.game import Game
from app.models.user import User
from app.services.job_queue import JobQueue
from app.services.analysis import AnalysisService


class FakeEngine:
    """Fake engine that returns deterministic results."""

    def __init__(self, responses: list[dict]):
        self.responses = responses
        self.call_count = 0

    async def analyze(self, board, **kwargs):
        if self.call_count >= len(self.responses):
            raise Exception("No more fake responses")
        resp = self.responses[self.call_count]
        self.call_count += 1

        class FakeInfo:
            def __init__(self, data):
                self.score_cp = data.get("score_cp")
                self.score_mate = data.get("score_mate")
                self.depth = data.get("depth", 10)
                self.nodes = data.get("nodes", 1000)
                self.pv = tuple(data.get("pv", []))

        class FakeBestMove:
            def __init__(self, move):
                self.move = move

        class FakeResult:
            def __init__(self, data):
                self.info = FakeInfo(data)
                self.bestmove = FakeBestMove(data.get("best_move", "e2e4"))
                self.engine_id_name = "Stockfish 16.1"

        return FakeResult(resp)


@pytest.fixture
async def test_user(db_session: AsyncSession) -> User:
    """Create a test user."""
    user = User(
        email=f"test-{uuid.uuid4().hex[:8]}@example.com",
        password_hash="hash",
        display_name="Test",
    )
    db_session.add(user)
    await db_session.flush()
    return user


@pytest.fixture
async def test_game(db_session: AsyncSession, test_user: User) -> Game:
    """Create a test game."""
    game = Game(
        user_id=test_user.id,
        source_type="upload",
        players={"white": "White", "black": "Black"},
        pgn_text="1. e4 e5 1-0",
    )
    db_session.add(game)
    await db_session.flush()
    return game


@pytest.fixture
def fake_engine_config():
    """Create a fake engine config."""
    from app.engine import EngineConfig
    return EngineConfig(
        path="/fake/stockfish",
        depth=10,
        threads=1,
        hash_mb=64,
        multipv=1,
    )


class TestJobQueue:
    """Tests for JobQueue."""

    @pytest.mark.asyncio
    async def test_enqueue_creates_job(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Enqueue creates a job with correct initial state."""
        job_queue = JobQueue(db_session)

        job = await job_queue.enqueue(test_game.id, test_user.id, JobType.ANALYSIS, {"depth": 16})

        assert job.id is not None
        assert job.game_id == test_game.id
        assert job.user_id == test_user.id
        assert job.status == JobStatus.QUEUED
        assert job.progress == 0.0
        assert job.job_type == JobType.ANALYSIS
        assert job.settings_json == {"depth": 16}

    @pytest.mark.asyncio
    async def test_claim_next_job_returns_queued(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Claim next job returns the oldest queued job."""
        job_queue = JobQueue(db_session)

        job1 = await job_queue.enqueue(test_game.id, test_user.id)
        job2 = await job_queue.enqueue(test_game.id, test_user.id)
        await db_session.commit()

        claimed = await job_queue.claim_next_job("worker-1")

        assert claimed is not None
        assert claimed.id == job1.id
        assert claimed.status == JobStatus.RUNNING
        assert claimed.started_at is not None
        assert claimed.heartbeat_at is not None
        assert claimed.settings_json.get("worker_id") == "worker-1"

    @pytest.mark.asyncio
    async def test_claim_next_job_skip_locked(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Multiple workers don't claim the same job - they get different jobs."""
        job_queue1 = JobQueue(db_session)
        job_queue2 = JobQueue(db_session)

        # Create TWO jobs so each worker can claim one
        await job_queue1.enqueue(test_game.id, test_user.id)
        await job_queue1.enqueue(test_game.id, test_user.id)
        await db_session.commit()

        job1 = await job_queue1.claim_next_job("worker-1")
        job2 = await job_queue2.claim_next_job("worker-2")

        assert job1 is not None
        assert job2 is not None
        assert job1.id != job2.id  # Different jobs
        assert job1.status == JobStatus.RUNNING
        assert job2.status == JobStatus.RUNNING

    @pytest.mark.asyncio
    async def test_update_progress(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Update progress updates job progress and heartbeat."""
        job_queue = JobQueue(db_session)

        job = await job_queue.enqueue(test_game.id, test_user.id)
        await db_session.commit()

        await job_queue.claim_next_job("worker-1")
        await db_session.commit()

        await job_queue.update_progress(job.id, 0.5, engine_name="Stockfish", engine_version="16.1")
        await db_session.commit()

        await db_session.refresh(job)
        assert job.progress == 0.5
        assert job.engine_name == "Stockfish"
        assert job.engine_version == "16.1"
        assert job.heartbeat_at is not None

    @pytest.mark.asyncio
    async def test_complete_job(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Complete job marks as completed with 100% progress."""
        job_queue = JobQueue(db_session)

        job = await job_queue.enqueue(test_game.id, test_user.id)
        await db_session.commit()
        await job_queue.claim_next_job("worker-1")
        await db_session.commit()

        await job_queue.complete_job(job.id, engine_name="Stockfish", engine_version="16.1")
        await db_session.commit()

        await db_session.refresh(job)
        assert job.status == JobStatus.COMPLETED
        assert job.progress == 1.0
        assert job.finished_at is not None

    @pytest.mark.asyncio
    async def test_fail_job(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Fail job marks as failed with error message."""
        job_queue = JobQueue(db_session)

        job = await job_queue.enqueue(test_game.id, test_user.id)
        await db_session.commit()
        await job_queue.claim_next_job("worker-1")
        await db_session.commit()

        await job_queue.fail_job(job.id, "Engine crashed", retryable=True)
        await db_session.commit()

        await db_session.refresh(job)
        assert job.status == JobStatus.FAILED
        assert job.error == "Engine crashed"
        assert job.finished_at is not None

    @pytest.mark.asyncio
    async def test_cancel_job_only_queued_or_running(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Cancel only works on queued or running jobs."""
        job_queue = JobQueue(db_session)

        # Test cancel queued
        job = await job_queue.enqueue(test_game.id, test_user.id)
        await db_session.commit()
        await job_queue.cancel_job(job.id)
        await db_session.commit()
        await db_session.refresh(job)
        assert job.status == JobStatus.CANCELLED

        # Test cancel completed (should fail)
        job2 = await job_queue.enqueue(test_game.id, test_user.id)
        await db_session.commit()
        await job_queue.claim_next_job("worker-1")
        await job_queue.complete_job(job2.id)
        await db_session.commit()

        result = await job_queue.cancel_job(job2.id)
        assert result is False  # Already completed

    @pytest.mark.asyncio
    async def test_requeue_stale_jobs(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Stale running jobs are requeued."""
        job_queue = JobQueue(db_session)

        job = await job_queue.enqueue(test_game.id, test_user.id)
        await db_session.commit()
        claimed_job = await job_queue.claim_next_job("worker-1")
        await db_session.commit()
        # Refresh the claimed job to get heartbeat_at
        await db_session.refresh(claimed_job)
        # Manually set old heartbeat
        claimed_job.heartbeat_at = claimed_job.heartbeat_at - timedelta(seconds=120)
        await db_session.commit()

        count = await job_queue.requeue_stale_jobs(60)
        await db_session.commit()

        assert count == 1
        await db_session.refresh(claimed_job)
        assert claimed_job.status == JobStatus.QUEUED
        assert claimed_job.progress == 0.0


class TestAnalysisService:
    """Tests for AnalysisService with fake engine."""

    @pytest.mark.asyncio
    async def test_start_analysis_creates_job(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Start analysis creates a job."""
        job_queue = JobQueue(db_session)
        analysis_service = AnalysisService(db_session, job_queue)

        job = await analysis_service.start_analysis(test_game.id, test_user.id, depth=10)

        assert job.id is not None
        assert job.game_id == test_game.id
        assert job.user_id == test_user.id
        assert job.settings_json["depth"] == 10

    @pytest.mark.asyncio
    async def test_start_analysis_denies_cross_user(self, db_session: AsyncSession, test_game: Game, test_user: User) -> None:
        """Start analysis denies access to other user's game."""
        user2 = User(
            email=f"user2-{uuid.uuid4().hex[:8]}@example.com",
            password_hash="hash",
            display_name="User2",
        )
        db_session.add(user2)
        await db_session.flush()

        job_queue = JobQueue(db_session)
        analysis_service = AnalysisService(db_session, job_queue)

        with pytest.raises(Exception, match="Game not found or access denied"):
            await analysis_service.start_analysis(test_game.id, user2.id)


class TestWorkerConcurrency:
    """Tests for worker concurrency behavior."""

    @pytest.mark.asyncio
    async def test_two_workers_never_same_job(self, test_engine) -> None:
        """Two workers processing simultaneously never take the same job."""
        from sqlalchemy.ext.asyncio import async_sessionmaker

        # Create user and game in a setup session
        async with async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)() as session:
            user = User(
                email=f"test-{uuid.uuid4().hex[:8]}@example.com",
                password_hash="hash",
                display_name="Test",
            )
            session.add(user)
            await session.flush()
            user_id = user.id

            game = Game(
                user_id=user_id,
                source_type="upload",
                players={"white": "White", "black": "Black"},
                pgn_text="1. e4 e5 1-0",
            )
            session.add(game)
            await session.flush()
            game_id = game.id
            await session.commit()

        # Create multiple jobs (10 jobs so each worker can claim 3 without overlap issues)
        async with async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)() as session:
            job_queue = JobQueue(session)
            for _ in range(10):
                await job_queue.enqueue(game_id, user_id)
            await session.commit()

        # Both workers claim jobs concurrently using separate sessions
        async def claim_jobs(worker_id, results):
            async with async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)() as session:
                job_queue = JobQueue(session)
                for _ in range(3):
                    job = await job_queue.claim_next_job(worker_id)
                    if job:
                        results.append(job.id)
                    await asyncio.sleep(0.01)

        results1 = []
        results2 = []
        await asyncio.gather(
            claim_jobs("worker-1", results1),
            claim_jobs("worker-2", results2),
        )

        # No overlap
        assert set(results1).isdisjoint(results2)
        # Total claimed <= 10
        assert len(results1) + len(results2) <= 10


class TestCrashRecovery:
    """Tests for crash recovery."""

    @pytest.mark.asyncio
    async def test_pgn_text_unchanged_after_retry(self, db_session: AsyncSession, test_user: User) -> None:
        """Retrying a job never modifies the original PGN text."""
        original_pgn = "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 1-0"
        game = Game(
            user_id=test_user.id,
            source_type="upload",
            players={"white": "White", "black": "Black"},
            pgn_text=original_pgn,
        )
        db_session.add(game)
        await db_session.flush()

        job_queue = JobQueue(db_session)
        job = await job_queue.enqueue(game.id, test_user.id)
        await db_session.commit()

        # Simulate failure
        await job_queue.claim_next_job("worker-1")
        await job_queue.fail_job(job.id, "Engine crashed")
        await db_session.commit()

        # Retry
        job.status = JobStatus.QUEUED
        job.progress = 0.0
        job.started_at = None
        job.finished_at = None
        job.heartbeat_at = None
        job.error = None
        await db_session.commit()

        # Verify PGN unchanged
        stmt = select(Game).where(Game.id == game.id)
        result = await db_session.execute(stmt)
        refreshed_game = result.scalar_one()
        assert refreshed_game.pgn_text == original_pgn


class TestEndToEnd:
    """End-to-end integration tests with fake engine."""

    @pytest.mark.asyncio
    async def test_qxf7_completes_with_7_positions(self, db_session: AsyncSession, test_user: User) -> None:
        """The Qxf7# fixture completes with 7 position rows (one per ply)."""
        from app.engine.math import DEFAULT_THRESHOLDS, DEFAULT_K

        # Qxf7# game: 1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7#
        pgn = """[Event "Test"]
[White "A"]
[Black "B"]
[Result "1-0"]

1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0"""

        game = Game(
            user_id=test_user.id,
            source_type="upload",
            players={"white": "White", "black": "Black"},
            pgn_text=pgn,
        )
        db_session.add(game)
        await db_session.flush()

        # Mock engine responses for each position (2 calls per position: before and after move)
        fake_responses = [
            # Position 1: after 1. e4 (before move)
            {"best_move": "e7e5", "score_cp": 20, "pv": ["e7e5"], "depth": 10, "nodes": 1000},
            # Position 1: after 1. e4 (after move 1...e5)
            {"best_move": "d1h5", "score_cp": 15, "pv": ["d1h5"], "depth": 10, "nodes": 1000},
            # Position 2: after 1... e5 (before move)
            {"best_move": "d1h5", "score_cp": 15, "pv": ["d1h5"], "depth": 10, "nodes": 1000},
            # Position 2: after 2. Qh5 (after move 2...Nc6)
            {"best_move": "b8c6", "score_cp": 10, "pv": ["b8c6"], "depth": 10, "nodes": 1000},
            # Position 3: after 2. Qh5 (before move)
            {"best_move": "b8c6", "score_cp": 10, "pv": ["b8c6"], "depth": 10, "nodes": 1000},
            # Position 3: after 2... Nc6 (after move 3. Bc4)
            {"best_move": "f1c4", "score_cp": 5, "pv": ["f1c4"], "depth": 10, "nodes": 1000},
            # Position 4: after 3. Bc4 (before move)
            {"best_move": "f1c4", "score_cp": 5, "pv": ["f1c4"], "depth": 10, "nodes": 1000},
            # Position 4: after 3... Bc4 (after move 3...Nf6)
            {"best_move": "g8f6", "score_cp": 0, "pv": ["g8f6"], "depth": 10, "nodes": 1000},
            # Position 5: after 3... Nf6 (before move)
            {"best_move": "g8f6", "score_cp": 0, "pv": ["g8f6"], "depth": 10, "nodes": 1000},
            # Position 5: after 4. Qh5 (after move 4...Qxf7#)
            {"best_move": "h5f7", "score_mate": 1, "pv": ["h5f7"], "depth": 10, "nodes": 1000},
            # Position 6: after 4. Qxf7# (before move - mate)
            {"best_move": "h5f7", "score_mate": 1, "pv": ["h5f7"], "depth": 10, "nodes": 1000},
            # Position 6: after mate (game over)
            {"best_move": "none", "score_mate": -1, "pv": [], "depth": 10, "nodes": 1000},
            # Position 7: after game over (placeholder)
            {"best_move": "none", "score_mate": -1, "pv": [], "depth": 10, "nodes": 1000},
            # Position 7: after game over (placeholder)
            {"best_move": "none", "score_mate": -1, "pv": [], "depth": 10, "nodes": 1000},
        ]

        with patch("app.services.analysis.analyze_position") as mock_analyze:
            call_count = [0]

            async def fake_analyze(board, config=None, depth=None, nodes=None, movetime_ms=None):
                if call_count[0] >= len(fake_responses):
                    raise Exception("No more fake responses")
                resp = fake_responses[call_count[0]]
                call_count[0] += 1

                class FakeInfo:
                    def __init__(self, data):
                        self.score_cp = data.get("score_cp")
                        self.score_mate = data.get("score_mate")
                        self.depth = data.get("depth", 10)
                        self.nodes = data.get("nodes", 1000)
                        self.pv = tuple(data.get("pv", []))

                class FakeBestMove:
                    def __init__(self, move):
                        self.move = move

                class FakeResult:
                    def __init__(self, data):
                        self.info = FakeInfo(data)
                        self.bestmove = FakeBestMove(data.get("best_move", "e2e4"))
                        self.engine_id_name = "Stockfish 16.1"

                return FakeResult(resp)

            mock_analyze.side_effect = fake_analyze

            job_queue = JobQueue(db_session)
            analysis_service = AnalysisService(db_session, job_queue)

            job = await analysis_service.start_analysis(game.id, test_user.id)
            # Run THIS job only: a global claim_next_job() can pick leftover
            # QUEUED jobs committed by earlier tests (order-dependent failure).
            # run_analysis_job requires RUNNING, so transition this job directly.
            job.status = JobStatus.RUNNING
            job.started_at = datetime.now(UTC)
            job.heartbeat_at = datetime.now(UTC)
            await db_session.commit()
            await analysis_service.run_analysis_job(job.id)

            # Verify 7 positions were analyzed (one per ply)
            from app.models.position_analysis import PositionAnalysis

            stmt = select(PositionAnalysis).where(PositionAnalysis.game_id == game.id)
            result = await db_session.execute(stmt)
            analyses = result.scalars().all()

            # Should have 7 positions (one for each ply in the 7-ply game)
            assert len(analyses) == 7

            # Last position should be mate
            last = analyses[-1]
            assert last.eval_after_mate is not None