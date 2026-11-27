"""Integration tests for job queue and analysis service."""

import asyncio
import uuid
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.engine import EngineConfig
from app.models.analysis_job import JobStatus, JobType
from app.models.game import Game
from app.models.position_analysis import PositionAnalysis
from app.models.user import User
from app.services.analysis import AnalysisService
from app.services.job_queue import JobQueue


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
    async def test_enqueue_creates_job(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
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
    async def test_claim_next_job_returns_queued(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
        """Claim next job returns the oldest queued job."""
        job_queue = JobQueue(db_session)

        job1 = await job_queue.enqueue(test_game.id, test_user.id)
        await job_queue.enqueue(test_game.id, test_user.id)
        await db_session.commit()

        claimed = await job_queue.claim_next_job("worker-1")

        assert claimed is not None
        assert claimed.id == job1.id
        assert claimed.status == JobStatus.RUNNING
        assert claimed.started_at is not None
        assert claimed.heartbeat_at is not None
        assert claimed.settings_json.get("worker_id") == "worker-1"

    @pytest.mark.asyncio
    async def test_claim_next_job_skip_locked(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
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
    async def test_update_progress(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
        """Update progress updates job progress and heartbeat."""
        job_queue = JobQueue(db_session)

        job = await job_queue.enqueue(test_game.id, test_user.id)
        await db_session.commit()

        await job_queue.claim_next_job("worker-1")
        await db_session.commit()

        await job_queue.update_progress(
            job.id, 0.5, engine_name="Stockfish", engine_version="16.1"
        )
        await db_session.commit()

        await db_session.refresh(job)
        assert job.progress == 0.5
        assert job.engine_name == "Stockfish"
        assert job.engine_version == "16.1"
        assert job.heartbeat_at is not None

    @pytest.mark.asyncio
    async def test_complete_job(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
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
    async def test_fail_job(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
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
    async def test_cancel_job_only_queued_or_running(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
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
    async def test_requeue_stale_jobs(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
        """Stale running jobs are requeued."""
        job_queue = JobQueue(db_session)

        await job_queue.enqueue(test_game.id, test_user.id)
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
    async def test_start_analysis_creates_job(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
        """Start analysis creates a job."""
        job_queue = JobQueue(db_session)
        analysis_service = AnalysisService(db_session, job_queue)

        job = await analysis_service.start_analysis(test_game.id, test_user.id, depth=10)

        assert job.id is not None
        assert job.game_id == test_game.id
        assert job.user_id == test_user.id
        assert job.settings_json["depth"] == 10

    @pytest.mark.asyncio
    async def test_start_analysis_denies_cross_user(
        self, db_session: AsyncSession, test_game: Game, test_user: User
    ) -> None:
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
        async_session = async_sessionmaker(
            test_engine, class_=AsyncSession, expire_on_commit=False
        )
        async with async_session() as session:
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
        async_session = async_sessionmaker(
            test_engine, class_=AsyncSession, expire_on_commit=False
        )
        async with async_session() as session:
            job_queue = JobQueue(session)
            for _ in range(10):
                await job_queue.enqueue(game_id, user_id)
            await session.commit()

        # Both workers claim jobs concurrently using separate sessions
        async def claim_jobs(worker_id, results):
            async with async_session() as session:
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

    @pytest.mark.asyncio
    async def test_four_workers_never_claim_same_of_twenty_jobs(self, test_engine) -> None:
        """Four concurrent workers claim a 20-job batch without duplicate IDs."""
        from sqlalchemy.ext.asyncio import async_sessionmaker

        async_session = async_sessionmaker(
            test_engine, class_=AsyncSession, expire_on_commit=False
        )
        async with async_session() as session:
            user = User(
                email=f"test-{uuid.uuid4().hex[:8]}@example.com",
                password_hash="hash",
                display_name="Test",
            )
            session.add(user)
            await session.flush()
            game = Game(
                user_id=user.id,
                source_type="upload",
                players={"white": "White", "black": "Black"},
                pgn_text="1. e4 e5 1-0",
            )
            session.add(game)
            await session.flush()
            queue = JobQueue(session)
            created_ids = []
            for _ in range(20):
                job = await queue.enqueue(game.id, user.id)
                created_ids.append(job.id)
            await session.commit()

        start = asyncio.Barrier(4)

        async def claim_all(worker_id: str) -> list[uuid.UUID]:
            claimed_ids: list[uuid.UUID] = []
            async with async_session() as session:
                queue = JobQueue(session)
                await start.wait()
                while job := await queue.claim_next_job(worker_id):
                    claimed_ids.append(job.id)
                    await asyncio.sleep(0)
            return claimed_ids

        worker_results = await asyncio.gather(
            *(claim_all(f"worker-{index}") for index in range(4))
        )
        claimed = [job_id for result in worker_results for job_id in result]

        assert len(set(claimed)) == len(claimed)
        assert set(created_ids).issubset(set(claimed))


class TestCrashRecovery:
    """Tests for crash recovery."""

    @pytest.mark.asyncio
    async def test_pgn_text_unchanged_after_retry(
        self, db_session: AsyncSession, test_user: User
    ) -> None:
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
    async def test_FR_04_qxf7_completes_with_8_positions(
        self,
        db_session: AsyncSession,
        test_user: User,
        fake_engine_config: EngineConfig,
    ) -> None:
        """The Qxf7# fixture stores the initial position and all seven plies."""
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

        # One engine result per board position: the initial position plus seven plies.
        fake_responses = [
            {"best_move": "e2e4", "score_cp": 0, "pv": ["e2e4"], "depth": 10, "nodes": 1000},
            {"best_move": "e7e5", "score_cp": 20, "pv": ["e7e5"], "depth": 10, "nodes": 1000},
            {"best_move": "d1h5", "score_cp": 15, "pv": ["d1h5"], "depth": 10, "nodes": 1000},
            {"best_move": "b8c6", "score_cp": 10, "pv": ["b8c6"], "depth": 10, "nodes": 1000},
            {"best_move": "f1c4", "score_cp": 5, "pv": ["f1c4"], "depth": 10, "nodes": 1000},
            {"best_move": "g8f6", "score_cp": 0, "pv": ["g8f6"], "depth": 10, "nodes": 1000},
            {"best_move": "h5f7", "score_mate": 1, "pv": ["h5f7"], "depth": 10, "nodes": 1000},
        ]

        with patch("app.services.analysis.analyze_position") as mock_analyze:
            base_call_count = [0]
            deeper_call_count = [0]

            async def fake_analyze(board, config=None, depth=None, nodes=None, movetime_ms=None):
                if depth == 10:
                    position_index = base_call_count[0]
                    base_call_count[0] += 1
                elif depth == 14:
                    position_index = board.ply()
                    deeper_call_count[0] += 1
                else:
                    raise AssertionError(f"Unexpected analysis depth: {depth}")
                if position_index >= len(fake_responses):
                    raise AssertionError(
                        f"No fake response for position {position_index} at depth {depth}"
                    )
                resp = fake_responses[position_index]

                class FakeInfo:
                    def __init__(self, data):
                        self.score_cp = data.get("score_cp")
                        self.score_mate = data.get("score_mate")
                        self.depth = depth or data.get("depth", 10)
                        self.nodes = data.get("nodes", 1000)
                        self.multipv = 1
                        self.pv = tuple(data.get("pv", []))

                class FakeBestMove:
                    def __init__(self, move):
                        self.move = move

                class FakeResult:
                    def __init__(self, data):
                        self.info = FakeInfo(data)
                        self.bestmove = FakeBestMove(data.get("best_move", "e2e4"))
                        self.engine_id_name = "Stockfish 16.1"
                        self.variations = (self.info,)

                return FakeResult(resp)

            mock_analyze.side_effect = fake_analyze

            job_queue = JobQueue(db_session)
            analysis_service = AnalysisService(
                db_session,
                job_queue,
                engine_config=replace(fake_engine_config, depth=16),
            )

            job = await analysis_service.start_analysis(game.id, test_user.id, depth=10)
            assert job.settings_json["depth"] == 10
            # Run THIS job only: a global claim_next_job() can pick leftover
            # QUEUED jobs committed by earlier tests (order-dependent failure).
            # run_analysis_job requires RUNNING, so transition this job directly.
            job.status = JobStatus.RUNNING
            job.started_at = datetime.now(UTC)
            job.heartbeat_at = datetime.now(UTC)
            await db_session.commit()
            await analysis_service.run_analysis_job(job.id)
            assert job.status == JobStatus.COMPLETED, (
                f"job status={job.status}; job.error={job.error!r}"
            )

            # Verify the initial position and all seven game plies were analyzed.
            stmt = select(PositionAnalysis).where(PositionAnalysis.game_id == game.id)
            result = await db_session.execute(stmt)
            analyses = result.scalars().all()

            assert len(analyses) == 8
            assert base_call_count[0] == 7
            assert deeper_call_count[0] == 0
            assert min(row.ply for row in analyses) == 0
            assert max(row.ply for row in analyses) == 7

            # Qxf7# is terminal: no engine call is made for the resulting board.
            final_position = next(row for row in analyses if row.ply == 7)
            assert final_position.eval_after_cp == 10_000
            assert final_position.eval_after_mate is None

    @pytest.mark.asyncio
    async def test_FR_04_stalemate_terminal_position_skips_engine_and_stores_draw(
        self, db_session: AsyncSession, test_user: User
    ) -> None:
        """A stalemate after one move is stored as a White-perspective draw."""
        pgn = '''[Event "Stalemate test"]
[SetUp "1"]
[FEN "k7/8/2K5/1Q6/8/8/8/8 w - - 0 1"]
[Result "1/2-1/2"]

1. Qb6 1/2-1/2'''
        game = Game(
            user_id=test_user.id,
            source_type="upload",
            players={"white": "White", "black": "Black"},
            pgn_text=pgn,
        )
        db_session.add(game)
        await db_session.flush()

        fake_result = MagicMock()
        fake_result.info.score_cp = 0
        fake_result.info.score_mate = None
        fake_result.info.depth = 10
        fake_result.info.nodes = 100
        fake_result.info.pv = ("b5b6",)
        fake_result.bestmove.move = "b5b6"
        fake_result.engine_id_name = "Stockfish 16.1"
        analyze_mock = AsyncMock(return_value=fake_result)

        with patch("app.services.analysis.analyze_position", analyze_mock):
            job_queue = JobQueue(db_session)
            analysis_service = AnalysisService(db_session, job_queue)
            job = await analysis_service.start_analysis(game.id, test_user.id)
            job.status = JobStatus.RUNNING
            job.started_at = datetime.now(UTC)
            job.heartbeat_at = datetime.now(UTC)
            await db_session.commit()
            await analysis_service.run_analysis_job(job.id)

        assert analyze_mock.await_count == 1
        result = await db_session.execute(
            select(PositionAnalysis).where(PositionAnalysis.game_id == game.id)
        )
        analyses = result.scalars().all()
        assert len(analyses) == 2
        final_position = next(row for row in analyses if row.ply == 1)
        assert final_position.eval_after_cp == 0
        assert final_position.eval_after_mate is None

    @pytest.mark.asyncio
    async def test_FR_06_critical_move_uses_depth_plus_four_result(
        self, db_session: AsyncSession, test_user: User
    ) -> None:
        """A deeper known-answer search replaces the preliminary critical label."""
        pgn = '''[Event "Depth test"]
[Result "*"]

1. e4 e5 *'''
        game = Game(
            user_id=test_user.id,
            source_type="upload",
            players={"white": "White", "black": "Black"},
            pgn_text=pgn,
        )
        db_session.add(game)
        await db_session.flush()

        expected = {
            (10, 0): (300, "d2d4"),
            (10, 1): (300, "e7e5"),
            (10, 2): (300, "g1f3"),
            (14, 0): (50, "e2e4"),
            (14, 1): (40, "e7e5"),
        }
        calls: list[tuple[int | None, int, int]] = []

        async def fake_analyze(board, config=None, depth=None, nodes=None, movetime_ms=None):
            key = (depth, board.ply())
            calls.append((*key, config.multipv))
            score_cp, best_move = expected[key]
            result = MagicMock()
            result.info.score_cp = score_cp
            result.info.score_mate = None
            result.info.depth = depth
            result.info.nodes = 100
            result.info.pv = (best_move,)
            result.bestmove.move = best_move
            result.engine_id_name = "Stockfish 16.1"
            result.variations = ()
            if key == (10, 0):
                best_line = MagicMock(score_cp=300, score_mate=None)
                runner_up = MagicMock(score_cp=0, score_mate=None)
                result.variations = (best_line, runner_up)
            return result

        with patch("app.services.analysis.analyze_position", side_effect=fake_analyze):
            job_queue = JobQueue(db_session)
            analysis_service = AnalysisService(db_session, job_queue)
            job = await analysis_service.start_analysis(game.id, test_user.id, depth=10)
            job.status = JobStatus.RUNNING
            job.started_at = datetime.now(UTC)
            job.heartbeat_at = datetime.now(UTC)
            await db_session.commit()
            await analysis_service.run_analysis_job(job.id)

        assert calls == [
            (10, 0, 2),
            (10, 1, 2),
            (10, 2, 2),
            (14, 0, 2),
            (14, 1, 2),
        ]
        result = await db_session.execute(
            select(PositionAnalysis).where(
                PositionAnalysis.game_id == game.id,
                PositionAnalysis.ply == 1,
            )
        )
        critical_position = result.scalar_one()
        assert critical_position.eval_before_cp == 50
        assert critical_position.eval_after_cp == 40
        assert critical_position.best_move == "e2e4"
        assert critical_position.depth == 14
        assert critical_position.label.value == "best"
        assert critical_position.is_critical is False
