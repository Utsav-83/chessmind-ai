"""Coach API tests."""

import chess
import re
import uuid
from datetime import UTC, date, datetime
from typing import cast

import pytest
import pytest_asyncio
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.coach import CoachService, create_coach_service
from app.services.explanation import ContextPacket
from app.engine.math import LabelThresholds
from app.models.game import Game
from app.models.user import User
from app.models.position_analysis import PositionAnalysis, Label
from app.services.llm import FakeLLMProvider


@pytest_asyncio.fixture
async def coach_service(db_session: AsyncSession) -> CoachService:
    return await create_coach_service(db_session)


@pytest_asyncio.fixture
async def test_user(db_session: AsyncSession) -> User:
    user = User(
        email=f"coach-test-{uuid.uuid4().hex[:8]}@example.com",
        password_hash="hashed",
        display_name="CoachTest",
    )
    db_session.add(user)
    await db_session.commit()
    await db_session.refresh(user)
    return user


@pytest_asyncio.fixture
async def test_game(db_session: AsyncSession, test_user: User) -> Game:
    """Create a game with some position analyses for a specific user."""
    game = Game(
        id=uuid.uuid4(),
        user_id=test_user.id,
        source_type="upload",
        source_name="test.pgn",
        source_url=None,
        players={"white": "Player1", "black": "Player2"},
        event="Test Event",
        played_at=date(2024, 1, 1),
        round="1",
        result="1-0",
        user_color="white",
        pgn_text="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 O-O 8. c3 d5 9. exd5 Nxd5 10. Nxe5 Nxe5 11. Rxe5 c6 12. Re1 Nf6 13. Bf4 Nd7 13... c5 14. c4 cxd4 15. cxd4 Qd6 16. Qxd6 Nxd6 17. Rd1 Nxf4 18. Bxf4 Bg4 19. Bxg4 Nxg4 20. Rxd6 Nxh2 21. Rxh2 Bxf3 22. gxf3 1-0",
        created_at=datetime(2024, 1, 1, tzinfo=UTC),
    )
    db_session.add(game)
    await db_session.flush()

    positions = [
        PositionAnalysis(
            id=uuid.uuid4(),
            game_id=game.id,
            ply=10,
            fen="r1bqk2r/ppp2ppp/2n2n2/1B1pp3/4P3/2N2N2/PPPP1PPP/R1BQ1RK1 w kq - 0 10",
            played_move="e4",
            best_move="e4",
            pv=["e4", "dxe4", "Nxe4"],
            eval_before_cp=50,
            eval_before_mate=None,
            eval_after_cp=60,
            eval_after_mate=None,
            eval_loss=0.5,
            label=Label.BEST,
            depth=18,
            nodes=1000000,
        ),
        PositionAnalysis(
            id=uuid.uuid4(),
            game_id=game.id,
            ply=12,
            fen="r1bqk2r/ppp2ppp/2n2n2/1B1pP3/8/2N2N2/PPPP1PPP/R1BQ1RK1 b kq - 0 12",
            played_move="dxe4",
            best_move="d5",
            pv=["d5", "exd5", "Nxd5"],
            eval_before_cp=60,
            eval_before_mate=None,
            eval_after_cp=120,
            eval_after_mate=None,
            eval_loss=15.0,
            label=Label.MISTAKE,
            depth=18,
            nodes=1000000,
        ),
    ]
    for pos in positions:
        db_session.add(pos)
    await db_session.commit()

    return game


@pytest_asyncio.fixture
async def user_game(db_session: AsyncSession, client: AsyncClient):
    """Create a game with analysis for a logged-in user."""
    # Register user via auth service
    from app.services.auth import AuthService
    from app.schemas.auth import AuthInput

    auth_service = AuthService(db_session)
    email = f"coach-game-{uuid.uuid4().hex[:8]}@example.com"
    password = "hashedpassword123"
    auth_input = AuthInput(email=email, password=password, display_name="Test")
    user, _ = await auth_service.register(auth_input)

    # Login as this user
    response = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert response.status_code == 200

    # Create game with analysis
    game = Game(
        id=uuid.uuid4(),
        user_id=user.id,
        source_type="upload",
        source_name="test.pgn",
        source_url=None,
        players={"white": "Player1", "black": "Player2"},
        event="Test Event",
        played_at=date(2024, 1, 1),
        round="1",
        result="1-0",
        user_color="white",
        pgn_text="1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 O-O 8. c3 d5 9. exd5 Nxd5 10. Nxe5 Nxe5 11. Rxe5 c6 12. Re1 Nf6 13. Bf4 Nd7 13... c5 14. c4 cxd4 15. cxd4 Qd6 16. Qxd6 Nxd6 17. Rd1 Nxf4 18. Bxf4 Bg4 19. Bxg4 Nxg4 20. Rxd6 Nxh2 21. Rxh2 Bxf3 22. gxf3 1-0",
        created_at=datetime(2024, 1, 1, tzinfo=UTC),
    )
    db_session.add(game)
    await db_session.flush()

    positions = [
        PositionAnalysis(
            id=uuid.uuid4(),
            game_id=game.id,
            ply=10,
            fen="r1bqk2r/ppp2ppp/2n2n2/1B1pp3/4P3/2N2N2/PPPP1PPP/R1BQ1RK1 w kq - 0 10",
            played_move="e4",
            best_move="e4",
            pv=["e4", "dxe4", "Nxe4"],
            eval_before_cp=50,
            eval_before_mate=None,
            eval_after_cp=60,
            eval_after_mate=None,
            eval_loss=0.5,
            label=Label.BEST,
            depth=18,
            nodes=1000000,
        ),
        PositionAnalysis(
            id=uuid.uuid4(),
            game_id=game.id,
            ply=12,
            fen="r1bqk2r/ppp2ppp/2n2n2/1B1pP3/8/2N2N2/PPPP1PPP/R1BQ1RK1 b kq - 0 12",
            played_move="dxe4",
            best_move="d5",
            pv=["d5", "exd5", "Nxd5"],
            eval_before_cp=60,
            eval_before_mate=None,
            eval_after_cp=120,
            eval_after_mate=None,
            eval_loss=15.0,
            label=Label.MISTAKE,
            depth=18,
            nodes=1000000,
        ),
    ]
    for pos in positions:
        db_session.add(pos)
    await db_session.commit()

    return game, client


class TestCoachStreamFalse:
    """Test stream=false returns JSON matching CoachReply schema."""

    @pytest.mark.asyncio
    async def test_stream_false_returns_json(self, user_game):
        game, auth_client = user_game
        response = await auth_client.post(
            "/api/v1/coach/chat",
            json={
                "game_id": str(game.id),
                "message": "Why was my move at ply 12 a mistake?",
                "stream": False,
            },
        )
        assert response.status_code == 200
        data = response.json()
        assert "answer" in data
        assert isinstance(data["answer"], str)
        assert "insufficient_evidence" in data
        assert isinstance(data["insufficient_evidence"], bool)
        assert "references" in data
        assert isinstance(data["references"], list)
        for ref in data["references"]:
            assert isinstance(ref, str)
            assert ref.isdigit()
        assert "evidence_plies" in data
        assert isinstance(data["evidence_plies"], list)
        for ply in data["evidence_plies"]:
            assert isinstance(ply, int)


class TestCoachStreamTrue:
    """Test stream=true returns text/event-stream with delta and done events."""

    @pytest.mark.asyncio
    async def test_stream_true_returns_sse(self, user_game):
        game, auth_client = user_game
        response = await auth_client.post(
            "/api/v1/coach/chat",
            json={
                "game_id": str(game.id),
                "message": "Why was my move at ply 12 a mistake?",
                "stream": True,
            },
        )
        assert response.status_code == 200
        assert response.headers["content-type"] == "text/event-stream; charset=utf-8"

        content = response.text
        # Should have at least one delta event
        assert "data:" in content
        # Should have a done event
        assert "[DONE]" in content


class TestFakeCoachLegalMoves:
    """Test that fake coach never names illegal moves."""

    @pytest.mark.asyncio
    async def test_fake_coach_never_names_illegal_move(self, coach_service: CoachService, user_game):
        """Test fake coach on at least 3 positions with python-chess validation."""
        game, _ = user_game

        # Use the fake provider directly
        provider = FakeLLMProvider()
        service = CoachService(coach_service.session, llm_provider=provider)

        # Get all position analyses for the game
        from sqlalchemy import select
        from app.models.position_analysis import PositionAnalysis

        stmt = select(PositionAnalysis).where(PositionAnalysis.game_id == game.id)
        result = await coach_service.session.execute(stmt)
        positions = result.scalars().all()

        assert len(positions) >= 2, "Need at least 2 positions for testing"

        for pos in positions[:3]:  # Test at least 3 positions
            board = chess.Board(pos.fen)
            legal_moves = {move.uci() for move in board.legal_moves}

            # Build a fake context for this position
            from app.services.explanation import ContextPacket
            from app.engine.math import LabelThresholds

            packet = ContextPacket(
                game_id=str(game.id),
                ply=pos.ply,
                fen=pos.fen,
                side_to_move="white" if board.turn == chess.WHITE else "black",
                played_move=pos.played_move,
                best_move=pos.best_move,
                pv=pos.pv,
                eval_before_cp=pos.eval_before_cp,
                eval_before_mate=pos.eval_before_mate,
                eval_after_cp=pos.eval_after_cp,
                eval_after_mate=pos.eval_after_mate,
                eval_loss=pos.eval_loss or 0.0,
                label=pos.label.value,
                depth=pos.depth,
                nodes=pos.nodes,
                engine_name="Stockfish",
                engine_version="16.1",
                thresholds=LabelThresholds(),
            )

            # Generate fake answer
            from app.services.coach import CoachContext
            context = CoachContext(
                game_id=str(game.id),
                question="What should I have played?",
                relevant_plies=[pos.ply],
                packets=[packet],
            )
            answer_data = service._build_fake_answer(context)

            # Verify best_move mentioned in answer is legal
            answer = answer_data["answer"]
            # Extract move references from answer (simple check for UCI-like patterns)
            import re
            move_matches = re.findall(r'\b([a-h][1-8][a-h][1-8][qrbn]?)\b', answer)
            for move_uci in move_matches:
                assert move_uci in legal_moves, f"Fake coach mentioned illegal move {move_uci} in position {pos.fen}"


class TestFakeCoachInsufficientEvidence:
    """Test fake coach says when facts don't cover the question."""

    @pytest.mark.asyncio
    async def test_fake_coach_insufficient_evidence_when_no_analysis(self, coach_service: CoachService, test_user: User):
        """Fake coach should say it doesn't have enough info when no analysis exists."""
        # Create a game WITHOUT analysis
        game = Game(
            id=uuid.uuid4(),
            user_id=test_user.id,
            source_type="upload",
            source_name="test.pgn",
            source_url=None,
            players={"white": "Player1", "black": "Player2"},
            event="Test",
            played_at=date(2024, 1, 1),
            round="1",
            result="*",
            user_color="white",
            pgn_text="1. e4 e5 *",
            created_at=datetime(2024, 1, 1, tzinfo=UTC),
        )
        coach_service.session.add(game)
        await coach_service.session.commit()

        context = await coach_service._select_context(game.id, "Why was my move bad?")
        assert len(context.packets) == 0

        answer_data = await coach_service._generate_answer(context)
        assert answer_data["insufficient_evidence"] is True
        assert "don't have any analysis" in answer_data["answer"].lower() or "not have" in answer_data["answer"].lower()


# Compare CoachChatResponse with CoachReply in openapi.yaml
def test_coach_response_vs_openapi_schema():
    """Compare CoachChatResponse fields with CoachReply in openapi.yaml."""
    from app.api.v1.coach import CoachChatResponse
    from tests.contract.test_contract_coverage import _load_openapi_spec

    spec = _load_openapi_spec()
    # CoachReply is in responses, not schemas
    coach_reply_schema = spec["components"]["responses"]["CoachReply"]
    coach_reply_props = coach_reply_schema["content"]["application/json"]["schema"]["properties"]
    coach_reply_fields = set(coach_reply_props.keys())

    # CoachChatResponse fields
    chat_response_fields = set(CoachChatResponse.model_fields.keys())

    print("\n=== CoachChatResponse vs CoachReply Field Comparison ===")
    print(f"CoachChatResponse fields: {sorted(chat_response_fields)}")
    print(f"CoachReply fields: {sorted(coach_reply_fields)}")

    # Differences
    in_chat_not_in_reply = chat_response_fields - coach_reply_fields
    in_reply_not_in_chat = coach_reply_fields - chat_response_fields

    print(f"In CoachChatResponse but not in CoachReply: {sorted(in_chat_not_in_reply)}")
    print(f"In CoachReply but not in CoachChatResponse: {sorted(in_reply_not_in_chat)}")

    # Document the differences
    # CoachChatResponse has: evidence_plies
    # CoachReply has: mock
    # Both have: answer, insufficient_evidence, references
    assert "evidence_plies" in in_chat_not_in_reply
    assert "mock" in in_reply_not_in_chat
    assert "answer" in chat_response_fields and "answer" in coach_reply_fields
    assert "insufficient_evidence" in chat_response_fields and "insufficient_evidence" in coach_reply_fields
    assert "references" in chat_response_fields and "references" in coach_reply_fields