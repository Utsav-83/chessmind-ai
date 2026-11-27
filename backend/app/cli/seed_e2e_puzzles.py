"""Seed the engine-verified puzzle catalog for isolated real-mode E2E runs."""

from __future__ import annotations

import asyncio
import json
import os
import sys

from sqlalchemy.engine import make_url


def require_isolated_database(database_name: str | None, database_url: str | None) -> str:
    if not database_name or not database_name.endswith(("_scratch", "_test")):
        raise RuntimeError("DB_NAME must end in _scratch or _test; refusing to seed puzzles")
    if not database_url:
        raise RuntimeError("DATABASE_URL must be explicitly set; refusing to seed puzzles")
    try:
        url_database_name = make_url(database_url).database
    except Exception as exc:
        raise RuntimeError("DATABASE_URL must be a valid SQLAlchemy URL") from exc
    if url_database_name != database_name:
        raise RuntimeError("DB_NAME must match the database selected by DATABASE_URL")
    return database_name


async def seed() -> dict[str, object]:
    database_name = require_isolated_database(
        os.environ.get("DB_NAME"), os.environ.get("DATABASE_URL")
    )

    # Import only after validating the target, because these imports construct
    # the application's database engine from DATABASE_URL.
    from app.core.database import async_session_maker, close_db
    from app.services.puzzle_workflow import PuzzleWorkflow

    try:
        async with async_session_maker() as session:
            puzzle_ids = await PuzzleWorkflow(session).seed_e2e_verified_catalog()
    finally:
        await close_db()
    return {"database": database_name, "verified_puzzle_ids": [str(item) for item in puzzle_ids]}


if __name__ == "__main__":
    sys.stdout.write(json.dumps(asyncio.run(seed()), indent=2) + "\n")
