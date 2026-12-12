"""Puzzle route contracts, privacy, and attempt validation (FR-12)."""

import uuid
from datetime import UTC, datetime

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.puzzle import Difficulty, Puzzle, SideToMove, VerificationStatus
from app.models.user import User


def _verified_fixture(owner_user_id: uuid.UUID | None = None) -> Puzzle:
    return Puzzle(
        owner_user_id=owner_user_id,
        fen="6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
        side_to_move=SideToMove.WHITE,
        theme="back_rank_mate",
        difficulty=Difficulty.EASY,
        solution_json={"solver_moves": ["a1a8"], "engine_replies": {}},
        verification_status=VerificationStatus.VERIFIED,
    )


@pytest.mark.asyncio
async def test_FR_12_puzzle_routes_require_authentication(client: AsyncClient) -> None:
    paths = (
        ("GET", "/api/v1/puzzles/next", None),
        ("POST", f"/api/v1/games/{uuid.uuid4()}/puzzles/generate", {}),
        ("POST", f"/api/v1/puzzles/{uuid.uuid4()}/hint", None),
        (
            "POST",
            f"/api/v1/puzzles/{uuid.uuid4()}/attempts",
            {"submitted_moves": ["a1a8"]},
        ),
    )
    for method, path, body in paths:
        response = await client.request(method, path, json=body)
        assert response.status_code == 401, (path, response.text)


@pytest.mark.asyncio
async def test_FR_12_next_puzzle_hides_solution_and_illegal_move_is_422(
    client: AsyncClient, auth_token: str, db_session: AsyncSession
) -> None:
    puzzle = Puzzle(
        owner_user_id=None,
        fen="6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
        side_to_move=SideToMove.WHITE,
        theme="back_rank_mate",
        difficulty=Difficulty.EASY,
        solution_json={"solver_moves": ["a1a8"], "engine_replies": {}},
        verification_status=VerificationStatus.VERIFIED,
        created_at=datetime(2000, 1, 1, tzinfo=UTC),
    )
    db_session.add(puzzle)
    await db_session.commit()

    next_response = await client.get("/api/v1/puzzles/next")
    assert next_response.status_code == 200, next_response.text
    assert "a1a8" not in next_response.text
    assert "solution_json" not in next_response.text

    attempt_response = await client.post(
        f"/api/v1/puzzles/{puzzle.id}/attempts", json={"submitted_moves": ["a1b2"]}
    )
    assert attempt_response.status_code == 422, attempt_response.text


@pytest.mark.asyncio
async def test_FR_12_unverified_puzzle_is_not_served(
    client: AsyncClient, auth_token: str, db_session: AsyncSession
) -> None:
    puzzle = Puzzle(
        owner_user_id=None,
        fen="6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
        side_to_move=SideToMove.WHITE,
        theme="back_rank_mate",
        difficulty=Difficulty.EASY,
        solution_json={"solver_moves": ["a1a8"], "engine_replies": {}},
        verification_status=VerificationStatus.PENDING,
    )
    db_session.add(puzzle)
    await db_session.commit()
    response = await client.get("/api/v1/puzzles/next")
    if response.status_code == 200:
        assert response.json()["id"] != str(puzzle.id)
    else:
        assert response.status_code == 404


@pytest.mark.asyncio
async def test_FR_12_generation_returns_job_envelope(
    client: AsyncClient, auth_token: str, uploaded_game_id: str
) -> None:
    response = await client.post(f"/api/v1/games/{uploaded_game_id}/puzzles/generate")
    assert response.status_code == 202, response.text
    assert response.json() == {"candidate_count": 0, "jobs": []}


@pytest.mark.asyncio
async def test_FR_12_hints_progress_and_correct_attempt_reveals_solution(
    client: AsyncClient, auth_token: str, db_session: AsyncSession
) -> None:
    puzzle = _verified_fixture()
    db_session.add(puzzle)
    await db_session.commit()

    first = await client.post(f"/api/v1/puzzles/{puzzle.id}/hint")
    second = await client.post(f"/api/v1/puzzles/{puzzle.id}/hint")
    assert first.status_code == second.status_code == 200
    assert (first.json()["hints_used"], first.json()["hint_level"]) == (1, "theme")
    assert (second.json()["hints_used"], second.json()["hint_level"]) == (2, "from_square")

    response = await client.post(
        f"/api/v1/puzzles/{puzzle.id}/attempts", json={"submitted_moves": ["a1a8"]}
    )
    assert response.status_code == 201, response.text
    assert response.json()["status"] == "correct"
    assert response.json()["hints_used"] == 2
    assert response.json()["solution_json"]["solver_moves"] == ["a1a8"]
    following = await client.get("/api/v1/puzzles/next")
    if following.status_code == 200:
        assert following.json()["id"] != str(puzzle.id)


@pytest.mark.asyncio
async def test_FR_13_multimove_attempt_resumes_after_engine_reply_without_early_solution(
    client: AsyncClient, auth_token: str, db_session: AsyncSession
) -> None:
    puzzle = Puzzle(
        owner_user_id=None,
        fen="r1b1rqk1/pp3p1p/2n1p1pQ/3p3N/3P4/2PB4/P4PPP/R4RK1 w - - 3 18",
        side_to_move=SideToMove.WHITE,
        theme="mate_in_n",
        difficulty=Difficulty.MEDIUM,
        solution_json={
            "solver_moves": ["h5f6", "h6h7"],
            "engine_replies": {"h5f6": "g8h8"},
        },
        verification_status=VerificationStatus.VERIFIED,
    )
    db_session.add(puzzle)
    await db_session.commit()

    first = await client.post(
        f"/api/v1/puzzles/{puzzle.id}/attempts",
        json={"submitted_moves": ["h5f6"]},
    )
    assert first.status_code == 201, first.text
    first_body = first.json()
    assert first_body["status"] == "in_progress"
    assert first_body["engine_reply"] == "g8h8"
    url = f"/api/v1/puzzles/{puzzle.id}/hint"
    assert (await client.post(url)).json()["hint"] == "Move the piece on h6."
    assert (await client.post(url)).json()["hint"] == "Play from h6 to h7."
    assert first_body.get("solution_json") is None
    assert "h6h7" not in first.text

    second = await client.post(
        f"/api/v1/puzzles/{puzzle.id}/attempts",
        json={"submitted_moves": ["h6h7"]},
    )
    assert second.status_code == 201, second.text
    second_body = second.json()
    assert second_body["status"] == "correct"
    assert second_body["is_correct"] is True
    assert second_body["submitted_moves"] == ["h5f6", "h6h7"]
    assert second_body["solution_json"]["solver_moves"] == ["h5f6", "h6h7"]


@pytest.mark.asyncio
async def test_FR_12_other_users_puzzle_returns_404(
    client: AsyncClient, auth_token: str, db_session: AsyncSession
) -> None:
    other_user = User(
        email=f"puzzle-owner-{uuid.uuid4().hex}@example.test",
        password_hash="test-only-not-used",
    )
    db_session.add(other_user)
    await db_session.flush()
    puzzle = _verified_fixture(other_user.id)
    db_session.add(puzzle)
    await db_session.commit()

    for suffix in ("hint", "attempts"):
        response = await client.post(
            f"/api/v1/puzzles/{puzzle.id}/{suffix}",
            json={"submitted_moves": ["a1a8"]} if suffix == "attempts" else None,
        )
        assert response.status_code == 404, response.text


@pytest.mark.asyncio
async def test_FR_13_final_hint_names_the_move(
    client: AsyncClient, auth_token: str, db_session: AsyncSession
) -> None:
    puzzle = _verified_fixture()
    db_session.add(puzzle)
    await db_session.commit()
    url = f"/api/v1/puzzles/{puzzle.id}/hint"
    for _ in range(2):
        hint = await client.post(url)
        assert "a8" not in hint.json()["hint"]
    final = await client.post(url)
    assert final.json()["hint"] == "Play from a1 to a8."
