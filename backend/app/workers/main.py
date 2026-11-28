"""Worker entry point: runs the job queue loop."""

import asyncio
import signal
import time
import uuid
from datetime import UTC, datetime

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.core.config import get_settings
from app.core.database import async_session_maker
from app.core.logging import get_logger, setup_logging
from app.integrations.service import IntegrationService
from app.models.analysis_job import JobStatus, JobType
from app.models.position_analysis import PositionAnalysis
from app.models.worker_heartbeat import WorkerHeartbeat
from app.services.analysis import create_analysis_service
from app.services.explanation import create_explanation_service
from app.services.job_queue import JobQueue
from app.services.puzzle_workflow import PuzzleWorkflow

logger = get_logger(__name__)


class Worker:
    """Background worker that processes analysis jobs."""

    def __init__(
        self,
        worker_id: str | None = None,
        heartbeat_interval: int = 10,
        stale_threshold: int = 60,
    ) -> None:
        self.worker_id = worker_id or f"worker-{uuid.uuid4().hex[:8]}"
        self.heartbeat_interval = heartbeat_interval
        self.stale_threshold = stale_threshold
        self._running = False
        self._engine = None
        self._session_factory: async_sessionmaker[AsyncSession] | None = None

    def _sessions(self) -> async_sessionmaker[AsyncSession]:
        if self._session_factory is None:
            raise RuntimeError("Worker session factory is not initialized")
        return self._session_factory

    async def start(self) -> None:
        """Initialize database connection and start the worker loop."""
        self._session_factory = async_session_maker
        self._running = True

        logger.info("worker_started", worker_id=self.worker_id)

        await self._update_heartbeats()

        # Run the main loop
        await self._run_loop()

    async def stop(self) -> None:
        """Stop the worker gracefully."""
        self._running = False
        logger.info("worker_stopped", worker_id=self.worker_id)

    async def _run_loop(self) -> None:
        """Main worker loop: claim jobs, process them, update heartbeats."""
        heartbeat_task = asyncio.create_task(self._heartbeat_loop())
        requeue_task = asyncio.create_task(self._requeue_stale_loop())

        try:
            while self._running:
                await self._process_one_job()
                # Small delay to prevent busy-waiting when queue is empty
                await asyncio.sleep(1)
        finally:
            heartbeat_task.cancel()
            requeue_task.cancel()
            try:
                await heartbeat_task
            except asyncio.CancelledError:
                pass
            try:
                await requeue_task
            except asyncio.CancelledError:
                pass

    async def _process_one_job(self) -> None:
        """Claim and process a single job."""
        async with self._sessions()() as session:
            job_queue = JobQueue(session)
            job = await job_queue.claim_next_job(self.worker_id)
            if job is None:
                return

            logger.info(
                "job_claimed",
                worker_id=self.worker_id,
                job_id=str(job.id),
                game_id=str(job.game_id),
                job_type=job.job_type.value,
            )
            started = time.perf_counter()

            # Process the job based on type
            try:
                if job.job_type == JobType.ANALYSIS:
                    analysis_service = await create_analysis_service(session)
                    await analysis_service.run_analysis_job(job.id)
                elif job.job_type == JobType.EXPLAIN:
                    explanation_service = await create_explanation_service(session)
                    # For explain jobs, the settings_json contains position_analysis_id
                    pos_id = job.settings_json.get("position_analysis_id")
                    if pos_id:
                        await create_explanation_service(session)
                        explanation_service = await create_explanation_service(session)
                        await explanation_service.generate_explanation(uuid.UUID(pos_id))
                    else:
                        raise ValueError(
                            "Explain job missing position_analysis_id in settings_json"
                        )
                elif job.job_type == JobType.PUZZLE_VERIFY:
                    await PuzzleWorkflow(session).run_verification_job(job.id)
                elif job.job_type == JobType.INTEGRATION_SYNC:
                    await IntegrationService(session).run_sync_job(job.id)
                else:
                    raise ValueError(f"Unknown job type: {job.job_type.value}")
            except Exception as e:
                error = str(e)
                await job_queue.fail_job(job.id, error, retryable=False)
                logger.error(
                    "job_failed",
                    worker_id=self.worker_id,
                    job_id=str(job.id),
                    game_id=str(job.game_id) if job.game_id else None,
                    job_type=job.job_type.value,
                    error=error,
                    duration_ms=int((time.perf_counter() - started) * 1000),
                )
            else:
                await session.refresh(job)
                duration_ms = int((time.perf_counter() - started) * 1000)
                if job.status == JobStatus.FAILED:
                    logger.error(
                        "job_failed",
                        worker_id=self.worker_id,
                        job_id=str(job.id),
                        game_id=str(job.game_id) if job.game_id else None,
                        job_type=job.job_type.value,
                        error=job.error or "Job failed",
                        duration_ms=duration_ms,
                    )
                elif job.status == JobStatus.COMPLETED:
                    count_result = await session.execute(
                        select(func.count(PositionAnalysis.id)).where(
                            PositionAnalysis.game_id == job.game_id
                        )
                    ) if job.game_id and job.job_type == JobType.ANALYSIS else None
                    positions_analyzed = count_result.scalar_one() if count_result else 0
                    logger.info(
                        "job_completed",
                        worker_id=self.worker_id,
                        job_id=str(job.id),
                        game_id=str(job.game_id) if job.game_id else None,
                        job_type=job.job_type.value,
                        duration_ms=duration_ms,
                        positions_analyzed=positions_analyzed,
                    )
            finally:
                await session.commit()

    async def _heartbeat_loop(self) -> None:
        """Periodically update heartbeat for running jobs."""
        while self._running:
            try:
                await asyncio.sleep(self.heartbeat_interval)
                await self._update_heartbeats()
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error("heartbeat_error", worker_id=self.worker_id, error=str(e))

    async def _update_heartbeats(self) -> None:
        """Update heartbeat for all jobs this worker is processing."""
        async with self._sessions()() as session:
            job_queue = JobQueue(session)
            now = datetime.now(UTC)
            heartbeat_stmt = pg_insert(WorkerHeartbeat).values(
                worker_id=self.worker_id,
                last_seen_at=now,
            )
            await session.execute(
                heartbeat_stmt.on_conflict_do_update(
                    index_elements=[WorkerHeartbeat.worker_id],
                    set_={"last_seen_at": now},
                )
            )
            # Find running jobs with this worker's ID in settings
            from sqlalchemy import select

            from app.models.analysis_job import AnalysisJob, JobStatus

            stmt = select(AnalysisJob).where(
                AnalysisJob.status == JobStatus.RUNNING,
            )
            result = await session.execute(stmt)
            jobs = result.scalars().all()

            for job in jobs:
                settings = job.settings_json
                if settings.get("worker_id") == self.worker_id:
                    await job_queue.update_heartbeat(job.id)

            await session.commit()

    async def _requeue_stale_loop(self) -> None:
        """Periodically requeue stale jobs."""
        while self._running:
            try:
                await asyncio.sleep(30)  # Check every 30 seconds
                await self._requeue_stale()
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error("requeue_stale_error", worker_id=self.worker_id, error=str(e))

    async def _requeue_stale(self) -> None:
        """Requeue jobs that have been running without heartbeat."""
        async with self._sessions()() as session:
            job_queue = JobQueue(session)
            count = await job_queue.requeue_stale_jobs(self.stale_threshold)
            if count > 0:
                logger.info("requeued_stale_jobs", worker_id=self.worker_id, count=count)
                await session.commit()


async def main() -> None:
    """Main entry point for the worker."""
    setup_logging()
    get_settings()

    worker = Worker()

    # Handle shutdown signals (Windows doesn't support add_signal_handler)
    try:
        loop = asyncio.get_event_loop()
        for sig in (signal.SIGTERM, signal.SIGINT):
            loop.add_signal_handler(sig, lambda: asyncio.create_task(worker.stop()))
    except NotImplementedError:
        # Windows: signals not supported, rely on KeyboardInterrupt
        pass

    try:
        await worker.start()
    except Exception as e:
        logger.error("worker_fatal_error", error=str(e))
        raise


if __name__ == "__main__":
    asyncio.run(main())
