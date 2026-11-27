import os
import subprocess
import sys
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient
from sqlalchemy import text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool


def _require_test_database_url(database_url: str | None) -> str:
    """Require an explicit test URL whose database name ends in ``_test``."""
    if not database_url:
        raise RuntimeError(
            "TEST_DATABASE_URL must be set explicitly; refusing to use a default or DATABASE_URL"
        )
    try:
        parsed_url = make_url(database_url)
    except Exception as exc:
        raise RuntimeError("TEST_DATABASE_URL must be a valid SQLAlchemy URL") from exc
    database_name = parsed_url.database
    if not database_name or not database_name.endswith("_test"):
        raise RuntimeError(
            "Refusing destructive test database operation: database name "
            f"{database_name!r} must end in '_test'"
        )
    return database_url


# Never fall back to DATABASE_URL or a built-in value: importing the test
# configuration requires the test target to be explicit in the environment.
TEST_DATABASE_URL = _require_test_database_url(os.environ.get("TEST_DATABASE_URL"))
os.environ["DATABASE_URL"] = TEST_DATABASE_URL

# Keep these imports below the validated environment assignment: app modules
# read the database setting and construct an engine during import.
from app.core.config import Settings  # noqa: E402
from app.core.database import get_db  # noqa: E402
from app.main import app  # noqa: E402

# backend/ directory (parent of tests/) - working dir for alembic subprocesses.
BACKEND_DIR = Path(__file__).resolve().parent.parent


def run_alembic(*args: str, check: bool = True) -> subprocess.CompletedProcess:
    """Run an alembic command against TEST_DATABASE_URL.

    The test schema is built exclusively by `alembic upgrade head` (never
    create_all) so the suite exercises exactly the schema the migrations
    produce. DATABASE_URL is overridden so a CI-level DATABASE_URL pointing
    at the main database can never leak into these runs.

    With check=False a non-zero exit is returned instead of raising (used by
    the `alembic check` drift test, which asserts on the exit code itself).
    """
    database_url = _require_test_database_url(TEST_DATABASE_URL)
    env = {
        **os.environ,
        "DATABASE_URL": database_url,
        "TEST_DATABASE_URL": database_url,
    }
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_DIR,
        env=env,
        capture_output=True,
        text=True,
    )
    if check and result.returncode != 0:
        raise RuntimeError(
            f"alembic {' '.join(args)} failed (exit {result.returncode}):\n"
            f"{result.stdout}\n{result.stderr}"
        )
    return result


@pytest.fixture(scope="session", autouse=True)
def _setup_structlog():
    """Configure structlog once per session so log records reach stdlib handlers.

    The ASGI test transport never runs the lifespan handler, so setup_logging()
    would otherwise never be called and log-capture tests would see nothing.
    """
    from app.core.logging import setup_logging

    setup_logging()


@pytest.fixture(scope="session")
def test_settings() -> Settings:
    return Settings(
        DATABASE_URL=TEST_DATABASE_URL,
        SECRET_KEY="test-secret-key-for-testing-min-32-chars-long",
        DEBUG=True,
        LOG_LEVEL="DEBUG",
        LOG_JSON=False,
    )


@pytest_asyncio.fixture(scope="session")
async def test_engine():
    database_url = _require_test_database_url(TEST_DATABASE_URL)
    expected_database = make_url(database_url).database
    engine = create_async_engine(
        database_url,
        poolclass=NullPool,
        echo=False,
    )
    # Reset the test database first so the schema comes ONLY from alembic:
    # a leftover from the old create_all-based conftest (or an interrupted
    # downgrade) must not make `upgrade head` fail with "already exists".
    async with engine.connect() as conn:
        actual_database = (await conn.execute(text("SELECT current_database()"))).scalar_one()
    if actual_database != expected_database:
        await engine.dispose()
        raise RuntimeError(
            "Refusing to reset schema: connected database "
            f"{actual_database!r} does not match TEST_DATABASE_URL target "
            f"{expected_database!r}"
        )
    async with engine.begin() as conn:
        await conn.execute(text("DROP SCHEMA public CASCADE"))
        await conn.execute(text("CREATE SCHEMA public"))
    run_alembic("upgrade", "head")
    yield engine
    # downgrade base (not drop_all): it removes alembic_version rows too, so
    # the next session's `upgrade head` starts from a clean slate.
    run_alembic("downgrade", "base")
    await engine.dispose()


@pytest_asyncio.fixture(scope="function")
async def db_session(test_engine) -> AsyncSession:
    async_session = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)
    async with async_session() as session:
        yield session
        await session.rollback()


@pytest_asyncio.fixture(scope="function")
async def client(db_session: AsyncSession) -> AsyncClient:
    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    async with AsyncClient(
        transport=ASGITransport(app=app),
        base_url="http://test",
        # OriginCheckMiddleware requires an allowed Origin on mutating
        # requests when DEBUG is false; tests opt in by default here and may
        # override per request.
        headers={"Origin": "http://localhost:3000"},
    ) as ac:
        yield ac

    app.dependency_overrides.clear()


@pytest_asyncio.fixture
async def auth_token(client: AsyncClient) -> str:
    """Register a fresh user through the API and return the session cookie (FR-01)."""
    import uuid as _uuid

    email = f"contract-{_uuid.uuid4().hex[:12]}@example.com"
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "ContractPass1!", "display_name": "Contract"},
    )
    assert response.status_code == 201, response.text
    for cookie in client.cookies.jar:
        if cookie.name == "chessmind_session":
            return cookie.value
    raise AssertionError("register did not set the chessmind_session cookie")


@pytest_asyncio.fixture
async def uploaded_game_id(client: AsyncClient) -> str:
    """Upload a valid PGN as the session user and return the created game id."""
    from pathlib import Path as _Path

    pgn = (_Path(__file__).parent / "fixtures" / "valid_mate.pgn").read_bytes()
    response = await client.post(
        "/api/v1/games/upload",
        files={"file": ("mate.pgn", pgn, "application/x-chess-pgn")},
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


# Contract test helper
@pytest.fixture
def openapi_spec():
    from pathlib import Path

    import yaml

    # Resolve relative to this file so the fixture works no matter which
    # directory pytest was started from (repo root, backend/, Docker /app).
    here = Path(__file__).resolve()
    for parent in here.parents:
        candidate = parent / "docs" / "openapi.yaml"
        if candidate.exists():
            with candidate.open(encoding="utf-8") as f:
                return yaml.safe_load(f)
    raise FileNotFoundError("docs/openapi.yaml not found in any parent of tests/")


@pytest.fixture
def validate_response_against_openapi():
    def _validate(response, operation_id: str, openapi_spec):
        """Validate a response against the OpenAPI spec by operationId."""
        from jsonschema import Draft202012Validator

        # Find the operation
        paths = openapi_spec.get("paths", {})
        operation = None
        for _path, methods in paths.items():
            for _method, op in methods.items():
                if isinstance(op, dict) and op.get("operationId") == operation_id:
                    operation = op
                    break
            if operation:
                break

        if not operation:
            raise ValueError(f"Operation {operation_id} not found in OpenAPI spec")

        # Get response schema for 200/201
        responses = operation.get("responses", {})
        success_response = responses.get("200") or responses.get("201")
        if not success_response:
            raise ValueError(f"No 200/201 response for {operation_id}")

        content = success_response.get("content", {})
        json_content = content.get("application/json", {})
        schema = json_content.get("schema", {})

        # Dereference schema. Root at the whole spec: refs are
        # "#/components/..." so indexing must start from the document root,
        # not from the components object.
        def deref(s, root):
            if isinstance(s, dict) and "$ref" in s:
                ref_path = s["$ref"].split("/")
                ref_obj = root
                for part in ref_path[1:]:  # Skip '#'
                    ref_obj = ref_obj[part]
                return deref(ref_obj, root)
            elif isinstance(s, dict):
                return {k: deref(v, root) for k, v in s.items()}
            elif isinstance(s, list):
                return [deref(item, root) for item in s]
            return s

        schema = deref(schema, openapi_spec)

        # Validate
        validator = Draft202012Validator(schema)
        errors = list(validator.iter_errors(response))
        if errors:
            raise AssertionError(f"Response validation failed for {operation_id}: {errors}")

        return True

    return _validate
