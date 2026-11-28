import uuid

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.position_analysis import Label, PositionAnalysis


async def _insert_positions(db_session: AsyncSession, game_id: str) -> None:
    fen = "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3"
    rows = [
        PositionAnalysis(
            game_id=uuid.UUID(game_id),
            ply=1,
            fen=fen,
            played_move="e2e4",
            eval_before_cp=12,
            eval_before_mate=None,
            eval_after_cp=-9,
            eval_after_mate=None,
            eval_loss=-0.09,
            best_move="e7e5",
            pv=["e7e5"],
            depth=16,
            nodes=1000,
            label=Label.MISTAKE,
            is_critical=False,
        ),
        PositionAnalysis(
            game_id=uuid.UUID(game_id),
            ply=2,
            fen=fen,
            played_move="g1f3",
            eval_before_cp=None,
            eval_before_mate=3,
            eval_after_cp=5,
            eval_after_mate=None,
            eval_loss=0.4,
            best_move="b8c6",
            pv=["b8c6"],
            depth=16,
            nodes=1000,
            label=Label.GOOD,
            is_critical=True,
        ),
        PositionAnalysis(
            game_id=uuid.UUID(game_id),
            ply=3,
            fen=fen,
            played_move="f3g5",
            eval_before_cp=None,
            eval_before_mate=None,
            eval_after_cp=None,
            eval_after_mate=None,
            eval_loss=None,
            best_move=None,
            pv=[],
            depth=16,
            nodes=1000,
            label=Label.BEST,
            is_critical=False,
        ),
    ]
    db_session.add_all(rows)
    await db_session.flush()


class TestAnalysisContract:
    """Contract tests for GET /api/v1/games/{id}/analysis (getGameAnalysis)."""

    @pytest.mark.asyncio
    async def test_get_game_analysis_matches_contract(
        self,
        client: AsyncClient,
        auth_token: str,
        uploaded_game_id: str,
        db_session: AsyncSession,
        openapi_spec,
        validate_response_against_openapi,
    ):
        """The real response body validates against PositionAnalysis in docs/openapi.yaml."""
        await _insert_positions(db_session, uploaded_game_id)

        response = await client.get(f"/api/v1/games/{uploaded_game_id}/analysis")
        assert response.status_code == 200, response.text
        data = response.json()
        validate_response_against_openapi(data, "getGameAnalysis", openapi_spec)

        assert [position["ply"] for position in data] == [1, 2, 3]

        first = data[0]
        assert first["eval_before"] == {"perspective": "white", "cp": 12}
        assert first["eval_after"] == {"perspective": "white", "cp": -9}
        assert first["eval_loss"] == 0.0
        for flat_field in (
            "eval_before_cp",
            "eval_before_mate",
            "eval_after_cp",
            "eval_after_mate",
        ):
            assert flat_field not in first

        second = data[1]
        assert second["eval_before"] == {"perspective": "white", "mate_in": 3}
        assert second["eval_after"] == {"perspective": "white", "cp": 5}
        assert second["eval_loss"] == 0.4

        third = data[2]
        assert third["eval_before"] == {"perspective": "white", "cp": 0}
        assert third["eval_after"] == {"perspective": "white", "cp": 0}
        assert third["eval_loss"] is None

    @pytest.mark.asyncio
    async def test_get_game_analysis_empty_report_matches_contract(
        self,
        client: AsyncClient,
        auth_token: str,
        uploaded_game_id: str,
        openapi_spec,
        validate_response_against_openapi,
    ):
        """A game without stored positions returns an empty list, not an error."""
        response = await client.get(f"/api/v1/games/{uploaded_game_id}/analysis")
        assert response.status_code == 200, response.text
        data = response.json()
        assert data == []
        validate_response_against_openapi(data, "getGameAnalysis", openapi_spec)
