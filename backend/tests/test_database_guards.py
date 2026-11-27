import os
import subprocess
import sys
from pathlib import Path

import pytest

from tests import conftest


def test_database_guard_rejects_production_url_without_connecting(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def fail_if_connection_is_attempted(*_args: object, **_kwargs: object) -> None:
        pytest.fail("database URL guard attempted to create a database connection")

    monkeypatch.setattr(conftest, "create_async_engine", fail_if_connection_is_attempted)

    with pytest.raises(RuntimeError, match="must end in '_test'"):
        conftest._require_test_database_url(
            "postgresql+asyncpg://tester:placeholder@127.0.0.1:5432/chessmind"
        )


def test_database_guard_rejects_missing_test_url() -> None:
    with pytest.raises(RuntimeError, match="TEST_DATABASE_URL must be set explicitly"):
        conftest._require_test_database_url(None)


def test_test_url_overrides_app_database_url_before_app_import() -> None:
    backend_dir = Path(__file__).resolve().parents[1]
    env = {
        **os.environ,
        "DATABASE_URL": "postgresql+asyncpg://tester:placeholder@127.0.0.1:5432/chessmind",
        "TEST_DATABASE_URL": (
            "postgresql+asyncpg://tester:placeholder@127.0.0.1:5432/chessmind_test"
        ),
    }
    script = "\n".join(
        [
            "import runpy",
            "runpy.run_path('tests/conftest.py')",
            "from app.core.config import get_settings",
            "from sqlalchemy.engine import make_url",
            "print(make_url(get_settings().DATABASE_URL).database)",
        ]
    )

    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=backend_dir,
        env=env,
        capture_output=True,
        text=True,
        timeout=15,
        check=False,
    )

    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "chessmind_test"
