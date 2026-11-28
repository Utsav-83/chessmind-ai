"""Worker lifecycle event tests for FR-18."""

import json
import logging
import uuid
from contextlib import asynccontextmanager
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.analysis_job import AnalysisJob, JobStatus, JobType
from app.models.game import Game
from app.models.user import User
from app.services.job_queue import JobQueue
from app.workers.main import Worker


@pytest.fixture
async def worker_game(db_session: AsyncSession) -> tuple[User, Game]:
    user = User(
        email=f"worker-{uuid.uuid4().hex}@example.com",
        password_hash="hash",
        display_name="Worker Test",
    )
    db_session.add(user)
    await db_session.flush()
    game = Game(
        user_id=user.id,
        source_type="upload",
        players={"white": "White", "black": "Black"},
        pgn_text="1. e4 e5 1-0",
    )
    db_session.add(game)
    await db_session.flush()
    return user, game


@asynccontextmanager
async def _session_context(session: AsyncSession):
    yield session


def _event_payload(records, event: str) -> dict:
    """Return the parsed JSON payload of the single record logging ``event``."""
    for record in records:
        try:
            payload = json.loads(record.getMessage())
        except ValueError:
            continue
        if isinstance(payload, dict) and payload.get("event") == event:
            return payload
    raise AssertionError(f"no structured JSON log record with event={event!r}")


async def _drop_leftover_queued_jobs(session: AsyncSession) -> None:
    """Discard QUEUED jobs committed by earlier tests.

    claim_next_job() takes the oldest QUEUED row, so leftovers from other
    test modules would be the job this worker actually processes.
    """
    await session.execute(delete(AnalysisJob).where(AnalysisJob.status == JobStatus.QUEUED))
    await session.commit()


@pytest.mark.asyncio
async def test_worker_logs_job_completed_fr_18(
    db_session: AsyncSession, worker_game: tuple[User, Game], caplog
) -> None:
    """Completed jobs emit the structured completion fields required by FR-18."""
    user, game = worker_game
    await _drop_leftover_queued_jobs(db_session)
    queue = JobQueue(db_session)
    job = await queue.enqueue(game.id, user.id, JobType.ANALYSIS)
    await db_session.commit()

    async def run(job_id):
        await queue.complete_job(job_id)
        await db_session.commit()

    worker = Worker(worker_id="test-worker")
    worker._session_factory = lambda: _session_context(db_session)
    caplog.set_level(logging.INFO)
    with patch(
        "app.workers.main.create_analysis_service",
        new=AsyncMock(return_value=SimpleNamespace(run_analysis_job=run)),
    ):
        await worker._process_one_job()

    payload = _event_payload(caplog.records, "job_completed")
    assert payload["job_id"] == str(job.id)
    assert payload["game_id"] == str(game.id)
    assert payload["job_type"] == "analysis"
    assert isinstance(payload["duration_ms"], int) and payload["duration_ms"] >= 0
    assert isinstance(payload["positions_analyzed"], int) and payload["positions_analyzed"] >= 0


@pytest.mark.asyncio
async def test_worker_logs_job_failed_and_persists_error_fr_18(
    db_session: AsyncSession, worker_game: tuple[User, Game], caplog
) -> None:
    """Failed jobs emit a message-only error and retain FAILED state and text (FR-18)."""
    user, game = worker_game
    await _drop_leftover_queued_jobs(db_session)
    queue = JobQueue(db_session)
    job = await queue.enqueue(game.id, user.id, JobType.ANALYSIS)
    await db_session.commit()

    async def run(_job_id):
        raise RuntimeError("engine unavailable")

    worker = Worker(worker_id="test-worker")
    worker._session_factory = lambda: _session_context(db_session)
    caplog.set_level(logging.ERROR)
    with patch(
        "app.workers.main.create_analysis_service",
        new=AsyncMock(return_value=SimpleNamespace(run_analysis_job=run)),
    ):
        await worker._process_one_job()

    await db_session.refresh(job)
    assert job.status == JobStatus.FAILED
    assert job.error == "engine unavailable"
    payload = _event_payload(caplog.records, "job_failed")
    assert payload["job_id"] == str(job.id)
    assert payload["game_id"] == str(game.id)
    assert payload["job_type"] == "analysis"
    assert payload["error"] == "engine unavailable"
    assert "Traceback" not in payload["error"]
    assert isinstance(payload["duration_ms"], int) and payload["duration_ms"] >= 0
