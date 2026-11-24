"""Worker entry point: runs the job queue loop."""

import asyncio
import os
import signal
import uuid
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from app.core.config import get_settings
from app.core.database import get_engine
from app.core.logging import get_logger, setup_logging
from app.models.analysis_job import AnalysisJob, JobStatus, JobType
from app.services.analysis import create_analysis_service
from app.services.explanation import create_explanation_service
from app.services.job_queue import JobQueue

logger = get_logger(__name__)


class Worker:
    """Background worker that processes analysis jobs."""

    def __init__(
        self,
        worker_id: Optional[str] = None,
        heartbeat_interval: int = 10,
        stale_threshold: int = 60,
    ) -> None:
        self.worker_id = worker_id or f"worker-{uuid.uuid4().hex[:8]}"
        self.heartbeat_interval = heartbeat_interval
        self.stale_threshold = stale_threshold
        self._running = False
        self._engine = None
        self._session_factory = None

    async def start(self) -> None:
        """Initialize database connection and start the worker loop."""
        settings = get_settings()
        self._engine = create_async_engine(
            settings.DATABASE_URL,
            pool_size=5,
            max_overflow=10,
            echo=False,
        )
        self._session_factory = async_sessionmaker(
            self._engine, class_=AsyncSession, expire_on_commit=False
        )
        self._running = True

        logger.info("worker_started", worker_id=self.worker_id)

        # Run the main loop
        await self._run_loop()

    async def stop(self) -> None:
        """Stop the worker gracefully."""
        self._running = False
        if self._engine:
            await self._engine.dispose()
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
        async with self._session_factory() as session:
            job_queue = JobQueue(session)
            job = await job_queue.claim_next_job(self.worker_id)
            if job is None:
                return

            logger.info("job_claimed", worker_id=self.worker_id, job_id=str(job.id), game_id=str(job.game_id), job_type=job.job_type.value)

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
                        raise ValueError("Explain job missing position_analysis_id in settings_json")
                else:
                    raise ValueError(f"Unknown job type: {job.job_type.value}")
            except Exception as e:
                logger.error("job_processing_failed", worker_id=self.worker_id, job_id=str(job.id), error=str(e))
                # The service handles marking the job as failed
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
        async with self._session_factory() as session:
            job_queue = JobQueue(session)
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
        async with self._session_factory() as session:
            job_queue = JobQueue(session)
            count = await job_queue.requeue_stale_jobs(self.stale_threshold)
            if count > 0:
                logger.info("requeued_stale_jobs", worker_id=self.worker_id, count=count)
                await session.commit()


async def main() -> None:
    """Main entry point for the worker."""
    setup_logging()
    settings = get_settings()

    worker = Worker()
    
    # Handle shutdown signals
    loop = asyncio.get_event_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, lambda: asyncio.create_task(worker.stop()))

    try:
        await worker.start()
    except Exception as e:
        logger.error("worker_fatal_error", error=str(e))
        raise


if __name__ == "__main__":
    asyncio.run(main())