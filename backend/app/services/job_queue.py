"""Database-backed job queue using FOR UPDATE SKIP LOCKED."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, cast

from sqlalchemy import select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.analysis_job import AnalysisJob, JobStatus, JobType


class JobQueueError(Exception):
    """Raised for job queue errors."""
    pass


class JobQueue:
    """Async job queue backed by PostgreSQL.

    Uses SELECT ... FOR UPDATE SKIP LOCKED to safely claim jobs
    without conflicts between multiple workers.
    """

    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def enqueue(
        self,
        game_id: uuid.UUID | None,
        user_id: uuid.UUID,
        job_type: JobType = JobType.ANALYSIS,
        settings: dict | None = None,
        integration_account_id: uuid.UUID | None = None,
    ) -> AnalysisJob:
        """Create a new queued job.

        Args:
            game_id: The game to analyze, when this job is game-scoped.
            user_id: The user who owns the game.
            job_type: Type of job (analysis, explain, puzzle_verify).
            settings: Job-specific settings (depth, multipv, etc.).
            integration_account_id: Linked account associated with the job, if any.

        Returns:
            The created AnalysisJob.
        """
        job = AnalysisJob(
            game_id=game_id,
            integration_account_id=integration_account_id,
            user_id=user_id,
            job_type=job_type,
            settings_json=settings or {},
            status=JobStatus.QUEUED,
            progress=0.0,
        )
        self.session.add(job)
        await self.session.flush()
        return job

    async def claim_next_job(self, worker_id: str) -> AnalysisJob | None:
        """Claim the next queued job for this worker.

        Uses FOR UPDATE SKIP LOCKED to atomically claim a job
        without race conditions.

        Args:
            worker_id: Unique identifier for this worker.

        Returns:
            The claimed AnalysisJob, or None if no jobs available.
        """
        # Find and lock the oldest queued job
        stmt = (
            select(AnalysisJob)
            .where(AnalysisJob.status == JobStatus.QUEUED)
            .order_by(AnalysisJob.created_at)
            .with_for_update(skip_locked=True)
            .limit(1)
        )
        result = await self.session.execute(stmt)
        job = result.scalar_one_or_none()

        if job is None:
            return None

        # Mark as running
        job.status = JobStatus.RUNNING
        job.started_at = datetime.now(UTC)
        job.heartbeat_at = datetime.now(UTC)
        # Store worker_id in settings_json for tracking
        settings = dict(job.settings_json)
        settings["worker_id"] = worker_id
        job.settings_json = settings

        await self.session.flush()
        # Persist the reservation before returning. If the caller closes this
        # session without committing, the transaction rollback would restore
        # QUEUED and let another worker claim the same job ID.
        await self.session.commit()
        return job

    async def update_heartbeat(self, job_id: uuid.UUID) -> bool:
        """Update the heartbeat timestamp for a running job.

        Args:
            job_id: The job to update.

        Returns:
            True if job was found and updated, False otherwise.
        """
        stmt = (
            update(AnalysisJob)
            .where(AnalysisJob.id == job_id)
            .values(heartbeat_at=datetime.now(UTC))
        )
        result = await self.session.execute(stmt)
        return cast(CursorResult[Any], result).rowcount > 0

    async def update_progress(
        self,
        job_id: uuid.UUID,
        progress: float,
        *,
        engine_name: str | None = None,
        engine_version: str | None = None,
    ) -> bool:
        """Update job progress.

        Args:
            job_id: The job to update.
            progress: Progress value 0.0 to 1.0.
            engine_name: Optional engine name.
            engine_version: Optional engine version.

        Returns:
            True if job was found and updated, False otherwise.
        """
        values: dict = {"progress": progress, "heartbeat_at": datetime.now(UTC)}
        if engine_name:
            values["engine_name"] = engine_name
        if engine_version:
            values["engine_version"] = engine_version

        stmt = update(AnalysisJob).where(AnalysisJob.id == job_id).values(**values)
        result = await self.session.execute(stmt)
        return cast(CursorResult[Any], result).rowcount > 0

    async def complete_job(
        self,
        job_id: uuid.UUID,
        *,
        engine_name: str | None = None,
        engine_version: str | None = None,
    ) -> bool:
        """Mark a job as completed.

        Args:
            job_id: The job to complete.
            engine_name: Optional engine name.
            engine_version: Optional engine version.

        Returns:
            True if job was found and updated, False otherwise.
        """
        stmt = (
            update(AnalysisJob)
            .where(AnalysisJob.id == job_id)
            .values(
                status=JobStatus.COMPLETED,
                progress=1.0,
                finished_at=datetime.now(UTC),
                heartbeat_at=datetime.now(UTC),
                engine_name=engine_name,
                engine_version=engine_version,
            )
        )
        result = await self.session.execute(stmt)
        return cast(CursorResult[Any], result).rowcount > 0

    async def fail_job(
        self,
        job_id: uuid.UUID,
        error: str,
        *,
        retryable: bool = True,
    ) -> bool:
        """Mark a job as failed.

        Args:
            job_id: The job to fail.
            error: Error message.
            retryable: Whether the job can be retried.

        Returns:
            True if job was found and updated, False otherwise.
        """
        stmt = (
            update(AnalysisJob)
            .where(AnalysisJob.id == job_id)
            .values(
                status=JobStatus.FAILED,
                error=error,
                finished_at=datetime.now(UTC),
                heartbeat_at=datetime.now(UTC),
            )
        )
        result = await self.session.execute(stmt)
        return cast(CursorResult[Any], result).rowcount > 0

    async def cancel_job(self, job_id: uuid.UUID) -> bool:
        """Cancel a queued or running job.

        Args:
            job_id: The job to cancel.

        Returns:
            True if job was found and updated, False otherwise.
        """
        stmt = (
            update(AnalysisJob)
            .where(AnalysisJob.id == job_id)
            .where(AnalysisJob.status.in_([JobStatus.QUEUED, JobStatus.RUNNING]))
            .values(
                status=JobStatus.CANCELLED,
                finished_at=datetime.now(UTC),
                heartbeat_at=datetime.now(UTC),
            )
        )
        result = await self.session.execute(stmt)
        return cast(CursorResult[Any], result).rowcount > 0

    async def get_job(self, job_id: uuid.UUID) -> AnalysisJob | None:
        """Get a job by ID with relationships loaded."""
        stmt = (
            select(AnalysisJob)
            .where(AnalysisJob.id == job_id)
            .options(selectinload(AnalysisJob.game), selectinload(AnalysisJob.user))
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def requeue_stale_jobs(self, stale_threshold_seconds: int = 60) -> int:
        """Requeue jobs that have been running without heartbeat.

        Args:
            stale_threshold_seconds: Seconds after which a running job is stale.

        Returns:
            Number of jobs requeued.
        """
        cutoff = datetime.now(UTC) - timedelta(seconds=stale_threshold_seconds)

        # Find running jobs with old heartbeat
        stale_jobs_stmt = select(AnalysisJob.id).where(
            AnalysisJob.status == JobStatus.RUNNING,
            AnalysisJob.heartbeat_at < cutoff,
        )
        result = await self.session.execute(stale_jobs_stmt)
        stale_job_ids = [row[0] for row in result.all()]

        if not stale_job_ids:
            return 0

        # Reset them to queued
        requeue_stmt = (
            update(AnalysisJob)
            .where(AnalysisJob.id.in_(stale_job_ids))
            .values(
                status=JobStatus.QUEUED,
                progress=0.0,
                started_at=None,
                finished_at=None,
                heartbeat_at=None,
                error=None,
            )
        )
        await self.session.execute(requeue_stmt)
        return len(stale_job_ids)

    async def get_user_jobs(
        self,
        user_id: uuid.UUID,
        status: JobStatus | None = None,
        limit: int = 20,
        offset: int = 0,
    ) -> list[AnalysisJob]:
        """Get jobs for a user."""
        stmt = select(AnalysisJob).where(AnalysisJob.user_id == user_id)
        if status:
            stmt = stmt.where(AnalysisJob.status == status)
        stmt = stmt.order_by(AnalysisJob.created_at.desc()).limit(limit).offset(offset)
        result = await self.session.execute(stmt)
        return list(result.scalars().all())
