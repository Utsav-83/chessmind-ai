"""Contract tests for the Prompt 7 auth error responses and typed exportMe.

Approved contract request 2026-11-18 (docs/CONTRACT_REQUESTS.md): every new
explicit 4xx status must be present in docs/openapi.yaml, must use the
project error envelope, must carry the code/message the frontend mock
handlers return, and the export must be typed and free of secrets.
"""

import json
import uuid

import pytest
from httpx import AsyncClient
from jsonschema import Draft202012Validator
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import login_rate_limiter


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    """The login limiter is a process-wide singleton; isolate every test."""
    login_rate_limiter._attempts.clear()
    yield
    login_rate_limiter._attempts.clear()


def _find_operation(openapi_spec: dict, operation_id: str) -> dict:
    for methods in openapi_spec.get("paths", {}).values():
        for op in methods.values():
            if isinstance(op, dict) and op.get("operationId") == operation_id:
                return op
    raise AssertionError(f"operation {operation_id} not found in contract")


def _deref(schema, root):
    if isinstance(schema, dict) and "$ref" in schema:
        target = schema["$ref"].split("/")
        obj = root
        for part in target[1:]:
            obj = obj[part]
        return _deref(obj, root)
    if isinstance(schema, dict):
        return {k: _deref(v, root) for k, v in schema.items()}
    if isinstance(schema, list):
        return [_deref(item, root) for item in schema]
    return schema


def _response_schema(openapi_spec: dict, operation_id: str, status_code: int):
    """Resolve the explicit response schema; fails if the status is only `default`."""
    op = _find_operation(openapi_spec, operation_id)
    responses = op.get("responses", {})
    response = responses.get(str(status_code))
    assert response is not None, (
        f"contract lacks an explicit {status_code} response for {operation_id}"
    )
    schema = response.get("content", {}).get("application/json", {}).get("schema")
    assert schema is not None, f"{operation_id} {status_code} has no JSON schema"
    return _deref(schema, openapi_spec)


def _validate(openapi_spec: dict, operation_id: str, status_code: int, body: dict) -> None:
    schema = _response_schema(openapi_spec, operation_id, status_code)
    errors = list(Draft202012Validator(schema).iter_errors(body))
    assert not errors, f"{operation_id} {status_code} body fails contract: {errors}"


def _assert_envelope(body: dict, *, code: str, message: str) -> None:
    assert set(body) == {"error"}, f"response is not the project envelope: {body}"
    error = body["error"]
    assert set(error) == {"code", "message", "request_id"}
    assert error["code"] == code
    assert error["message"] == message
    assert error["request_id"]


async def _register(client: AsyncClient, email: str, password: str = "ContractPass1!") -> None:
    response = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "display_name": "Contract"},
    )
    assert response.status_code == 201, response.text


class TestAuthErrorContract:
    async def test_register_duplicate_email_409(
        self, client: AsyncClient, openapi_spec
    ):
        email = f"dup-{uuid.uuid4().hex[:10]}@example.com"
        await _register(client, email)
        response = await client.post(
            "/api/v1/auth/register", json={"email": email, "password": "ContractPass1!"}
        )
        assert response.status_code == 409
        body = response.json()
        _assert_envelope(body, code="INVALID_EMAIL", message="Email already registered")
        _validate(openapi_spec, "register", 409, body)

    async def test_register_short_password_422_uses_envelope(
        self, client: AsyncClient, openapi_spec
    ):
        response = await client.post(
            "/api/v1/auth/register",
            json={"email": f"short-{uuid.uuid4().hex[:8]}@example.com", "password": "short"},
        )
        assert response.status_code == 422
        body = response.json()
        _assert_envelope(
            body,
            code="INVALID_CREDENTIALS",
            message="Password must contain at least 8 characters.",
        )
        _validate(openapi_spec, "register", 422, body)

    async def test_register_invalid_email_422_uses_envelope(
        self, client: AsyncClient, openapi_spec
    ):
        response = await client.post(
            "/api/v1/auth/register",
            json={"email": "not-an-email", "password": "ContractPass1!"},
        )
        assert response.status_code == 422
        body = response.json()
        _assert_envelope(body, code="INVALID_EMAIL", message="Enter a valid email address.")
        _validate(openapi_spec, "register", 422, body)

    async def test_login_wrong_password_401(
        self, client: AsyncClient, openapi_spec
    ):
        email = f"login-{uuid.uuid4().hex[:10]}@example.com"
        await _register(client, email)
        response = await client.post(
            "/api/v1/auth/login", json={"email": email, "password": "WrongPassword1!"}
        )
        assert response.status_code == 401
        body = response.json()
        _assert_envelope(
            body, code="INVALID_CREDENTIALS", message="Invalid email or password"
        )
        _validate(openapi_spec, "login", 401, body)

    async def test_login_rate_limited_429_uses_envelope(
        self, client: AsyncClient, openapi_spec
    ):
        email = f"ratelimit-{uuid.uuid4().hex[:10]}@example.com"
        await _register(client, email)
        for _ in range(5):
            blocked_step = await client.post(
                "/api/v1/auth/login", json={"email": email, "password": "WrongPassword1!"}
            )
            assert blocked_step.status_code == 401
        response = await client.post(
            "/api/v1/auth/login", json={"email": email, "password": "WrongPassword1!"}
        )
        assert response.status_code == 429
        body = response.json()
        _assert_envelope(
            body,
            code="INVALID_CREDENTIALS",
            message="Too many login attempts. Please try again later.",
        )
        _validate(openapi_spec, "login", 429, body)
        # The backend sends no Retry-After header, so none is documented.

    async def test_me_without_cookie_401_matches_mock(
        self, client: AsyncClient, openapi_spec
    ):
        response = await client.get("/api/v1/auth/me")
        assert response.status_code == 401
        body = response.json()
        _assert_envelope(
            body, code="UNAUTHENTICATED", message="Sign in is required."
        )
        _validate(openapi_spec, "getMe", 401, body)

    async def test_get_game_cross_user_404(
        self, client: AsyncClient, auth_token: str, uploaded_game_id: str, openapi_spec
    ):
        # The upload above ran as user A; register user B (new cookie) and
        # ask for A's game: 404, never 403 (AGENTS rule 5).
        await _register(client, f"other-{uuid.uuid4().hex[:10]}@example.com")
        response = await client.get(f"/api/v1/games/{uploaded_game_id}")
        assert response.status_code == 404
        body = response.json()
        _assert_envelope(body, code="NOT_FOUND", message="Game not found.")
        _validate(openapi_spec, "getGame", 404, body)


class TestExportContract:
    async def test_export_is_typed_and_free_of_secrets(
        self,
        client: AsyncClient,
        db_session: AsyncSession,
        auth_token: str,
        uploaded_game_id: str,
        openapi_spec,
    ):
        from sqlalchemy import select

        from app.models import AnalysisJob, Game, Puzzle, PuzzleAttempt
        from app.models.puzzle import Difficulty, SideToMove

        owner_id = (
            await db_session.execute(
                select(Game.user_id).where(Game.id == uuid.UUID(uploaded_game_id))
            )
        ).scalar_one()

        job = AnalysisJob(game_id=uuid.UUID(uploaded_game_id), user_id=owner_id)
        puzzle = Puzzle(
            owner_user_id=owner_id,
            fen="startpos-fen",
            side_to_move=SideToMove.WHITE,
            theme="fork",
            difficulty=Difficulty.MEDIUM,
            solution_json={"solver_moves": ["e2e4"]},
        )
        db_session.add_all([job, puzzle])
        await db_session.flush()
        attempt = PuzzleAttempt(puzzle_id=puzzle.id, user_id=owner_id)
        db_session.add(attempt)
        await db_session.flush()

        response = await client.get("/api/v1/users/me/export")
        assert response.status_code == 200
        body = response.json()

        # Exactly the four approved keys; UserExport is additionalProperties:false.
        assert set(body) == {"user", "games", "analyses", "puzzle_attempts"}
        assert isinstance(body["games"], list) and body["games"]
        assert isinstance(body["analyses"], list) and body["analyses"]
        assert isinstance(body["puzzle_attempts"], list) and body["puzzle_attempts"]
        _validate(openapi_spec, "exportMe", 200, body)

        # Privacy: no password, hash or token may ever appear in an export.
        serialized = json.dumps(body).lower()
        for forbidden in (
            "password",
            "password_hash",
            "argon2",
            "token",
            "secret",
            "chessmind_session",
            "authorization",
            "cookie",
        ):
            assert forbidden not in serialized, f"export leaked {forbidden!r}"
