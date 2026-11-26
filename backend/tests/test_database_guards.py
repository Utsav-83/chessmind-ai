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
