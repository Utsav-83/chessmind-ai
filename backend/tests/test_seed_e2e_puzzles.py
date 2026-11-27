import pytest

from app.cli.seed_e2e_puzzles import require_isolated_database


def test_seed_e2e_puzzles_refuses_real_database_name_without_connecting() -> None:
    with pytest.raises(RuntimeError, match="DB_NAME must end in _scratch or _test"):
        require_isolated_database(
            "chessmind",
            "postgresql+asyncpg://chessmind:chessmind@127.0.0.1:5432/chessmind",
        )


def test_seed_e2e_puzzles_refuses_database_url_name_mismatch() -> None:
    with pytest.raises(RuntimeError, match="must match"):
        require_isolated_database(
            "chessmind_scratch",
            "postgresql+asyncpg://chessmind:chessmind@127.0.0.1:5432/chessmind",
        )
