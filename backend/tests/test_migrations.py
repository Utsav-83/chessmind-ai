"""Prove the alembic-migrated schema matches the models for every users.id FK."""

import asyncio
import os
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine

from app.core.config import get_settings
from app.models import Base

SCRATCH_DB = "chessmind_fk_check"

EXPECTED_USER_FKS: dict[str, tuple[str, str]] = {
    "analysis_jobs": ("user_id", "CASCADE"),
    "audit_events": ("user_id", "SET NULL"),
    "games": ("user_id", "CASCADE"),
    "player_profiles": ("user_id", "CASCADE"),
    "puzzles": ("owner_user_id", "CASCADE"),
    "puzzle_attempts": ("user_id", "CASCADE"),
    "recommendations": ("user_id", "CASCADE"),
}

CONFDELTYPE_ACTIONS: dict[str, str] = {
    "a": "NO ACTION",
    "c": "CASCADE",
    "n": "SET NULL",
    "r": "SET DEFAULT",
    "d": "SET DEFAULT",
}

TERMINATE_CONNECTIONS_SQL = text(
    "SELECT pg_terminate_backend(pid) FROM pg_stat_activity "
    "WHERE datname = :dbname AND pid <> pg_backend_pid()"
)

USER_FKS_SQL = text(
    "SELECT src.relname AS table_name, att.attname AS column_name, "
    "con.confdeltype::text AS confdeltype "
    "FROM pg_constraint con "
    "JOIN pg_class src ON src.oid = con.conrelid "
    "JOIN pg_class ref ON ref.oid = con.confrelid "
    "JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY (con.conkey) "
    "WHERE con.contype = 'f' AND ref.relname = 'users' "
    "ORDER BY src.relname"
)


def _database_url(database: str) -> str:
    parts = urlsplit(get_settings().DATABASE_URL)
    return urlunsplit((parts.scheme, parts.netloc, "/" + database, "", ""))


async def _recreate_database(admin_url: str) -> None:
    engine = create_async_engine(admin_url)
    try:
        async with engine.connect() as conn:
            auto = await conn.execution_options(isolation_level="AUTOCOMMIT")
            await auto.execute(TERMINATE_CONNECTIONS_SQL, {"dbname": SCRATCH_DB})
            await auto.execute(text(f'DROP DATABASE IF EXISTS "{SCRATCH_DB}"'))
            await auto.execute(text(f'CREATE DATABASE "{SCRATCH_DB}"'))
    finally:
        await engine.dispose()


async def _drop_database(admin_url: str) -> None:
    engine = create_async_engine(admin_url)
    try:
        async with engine.connect() as conn:
            auto = await conn.execution_options(isolation_level="AUTOCOMMIT")
            await auto.execute(TERMINATE_CONNECTIONS_SQL, {"dbname": SCRATCH_DB})
            await auto.execute(text(f'DROP DATABASE IF EXISTS "{SCRATCH_DB}"'))
    finally:
        await engine.dispose()


def _upgrade_scratch_to_head() -> None:
    backend_dir = Path(__file__).resolve().parents[1]
    env = dict(os.environ)
    env["DATABASE_URL"] = _database_url(SCRATCH_DB)
    result = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=backend_dir,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )
    assert result.returncode == 0, (
        f"alembic upgrade head exited {result.returncode}\n"
        f"stdout:\n{result.stdout}\nstderr:\n{result.stderr}"
    )


async def _introspect_user_fks(scratch_url: str) -> dict[str, tuple[str, str]]:
    engine = create_async_engine(scratch_url)
    try:
        async with engine.connect() as conn:
            rows = (await conn.execute(USER_FKS_SQL)).all()
    finally:
        await engine.dispose()
    fks: dict[str, tuple[str, str]] = {}
    for table_name, column_name, confdeltype in rows:
        assert table_name not in fks, f"multiple user-referencing FKs on table {table_name}"
        fks[table_name] = (column_name, CONFDELTYPE_ACTIONS[confdeltype])
    return fks


def _model_user_fks() -> dict[str, tuple[str, str]]:
    fks: dict[str, tuple[str, str]] = {}
    for table in Base.metadata.sorted_tables:
        for fk in table.foreign_keys:
            if fk.target_fullname == "users.id":
                fks[table.name] = (fk.parent.name, fk.ondelete or "NO ACTION")
    return fks


def test_migrated_user_fks_match_model() -> None:
    admin_url = _database_url("postgres")
    asyncio.run(_recreate_database(admin_url))
    try:
        _upgrade_scratch_to_head()
        db_fks = asyncio.run(_introspect_user_fks(_database_url(SCRATCH_DB)))
        model_fks = _model_user_fks()

        assert model_fks == EXPECTED_USER_FKS, (
            "model user FKs no longer match EXPECTED_USER_FKS; update the hardcoded dict "
            f"(model: {model_fks})"
        )
        db_only = sorted(set(db_fks) - set(model_fks))
        model_only = sorted(set(model_fks) - set(db_fks))
        assert not db_only and not model_only, (
            f"user FK table parity broken; db-only: {db_only}, model-only: {model_only}"
        )
        for table_name, expected in model_fks.items():
            assert db_fks[table_name] == expected, (
                f"{table_name}.{expected[0]} ondelete differs: "
                f"db={db_fks[table_name][1]!r}, model={expected[1]!r}"
            )
    finally:
        asyncio.run(_drop_database(admin_url))
