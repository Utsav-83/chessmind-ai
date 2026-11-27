#!/usr/bin/env python3
"""Seed an isolated demo database with two games and queued analyses."""

from __future__ import annotations

import asyncio
import json
import os
import sys
from pathlib import Path

from sqlalchemy.engine import make_url


def require_isolated_database() -> str:
    database_url = os.environ.get("DATABASE_URL")
    if not database_url:
        raise RuntimeError("DATABASE_URL must be explicitly set; refusing a default database")
    try:
        database_name = make_url(database_url).database
    except Exception as exc:
        raise RuntimeError("DATABASE_URL must be a valid SQLAlchemy URL") from exc
    if not database_name or not database_name.endswith(("_scratch", "_test")):
        raise RuntimeError(
            f"Refusing to seed database {database_name!r}; name must end in _scratch or _test"
        )
    return database_name


DATABASE_NAME = require_isolated_database()
BACKEND_DIR = Path(__file__).resolve().parents[1] / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402

from app.core.database import async_session_maker, close_db  # noqa: E402
from app.models.analysis_job import AnalysisJob, JobStatus, JobType  # noqa: E402
from app.models.game import Game  # noqa: E402
from app.models.user import User  # noqa: E402
from app.schemas.auth import AuthInput  # noqa: E402
from app.services.analysis import AnalysisService  # noqa: E402
from app.services.auth import AuthService  # noqa: E402
from app.services.game import GameService  # noqa: E402
from app.services.job_queue import JobQueue  # noqa: E402
from app.services.pgn import normalize_pgn  # noqa: E402


DEMO_GAMES = (
    ("valid_mate.pgn", "white"),
    ("valid_foolmate.pgn", "black"),
)


async def seed() -> dict[str, object]:
    email = os.environ.get("DEMO_EMAIL", "demo@chessmind.local").strip().lower()
    password = os.environ.get("DEMO_PASSWORD")
    if not password:
        raise RuntimeError("Set DEMO_PASSWORD; the seed script never chooses or prints a password")

    fixture_dir = BACKEND_DIR / "tests" / "fixtures"
    created_games: list[str] = []
    queued_jobs: list[str] = []

    async with async_session_maker() as session:
        user_result = await session.execute(select(User).where(User.email == email))
        user = user_result.scalar_one_or_none()
        if user is None:
            auth = AuthService(session)
            user, _ = await auth.register(
                AuthInput(
                    email=email,
                    password=password,
                    display_name="ChessMind Demo",
                )
            )
        elif not AuthService(session).verify_password(password, user.password_hash):
            raise RuntimeError(
                "DEMO_PASSWORD does not match the existing demo account; "
                "no account password was changed"
            )

        game_service = GameService(session)
        analysis_service = AnalysisService(session, JobQueue(session))

        for fixture_name, user_color in DEMO_GAMES:
            pgn_bytes = (fixture_dir / fixture_name).read_bytes()
            normalized_pgn = normalize_pgn(pgn_bytes.decode("utf-8"))
            game_result = await session.execute(
                select(Game).where(
                    Game.user_id == user.id,
                    Game.pgn_text == normalized_pgn,
                )
            )
            game = game_result.scalar_one_or_none()
            if game is None:
                game, _ = await game_service.upload_game(
                    str(user.id), pgn_bytes, user_color
                )
                created_games.append(str(game.id))

            existing_job_result = await session.execute(
                select(AnalysisJob.id)
                .where(
                    AnalysisJob.game_id == game.id,
                    AnalysisJob.job_type == JobType.ANALYSIS,
                    AnalysisJob.status.in_((JobStatus.QUEUED, JobStatus.RUNNING, JobStatus.COMPLETED)),
                )
                .limit(1)
            )
            if existing_job_result.scalar_one_or_none() is None:
                job = await analysis_service.start_analysis(game.id, user.id)
                queued_jobs.append(str(job.id))

        await session.commit()

    await close_db()
    return {
        "database": DATABASE_NAME,
        "email": email,
        "created_game_ids": created_games,
        "queued_analysis_job_ids": queued_jobs,
        "note": "Existing games/jobs were reused; the demo password was not printed.",
    }


if __name__ == "__main__":
    print(json.dumps(asyncio.run(seed()), indent=2))
