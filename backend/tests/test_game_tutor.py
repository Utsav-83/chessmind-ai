"""FR-07/FR-17. Only local Stockfish supplies the moves."""
import asyncio
import chess
import pytest
from app.services.game_tutor import explain
from app.services.llm import FakeLLMProvider


def test_fr17_rejects_illegal_input_before_provider():
    with pytest.raises(ValueError):
        asyncio.run(explain(None, {"fen": chess.STARTING_FEN, "move": "e2e5", "question": "Why?"}))


@pytest.mark.engine
def test_fr07_fools_mate_and_private_question(monkeypatch):
    board = chess.Board()
    board.push_san("f3")
    board.push_san("e5")
    provider = FakeLLMProvider()
    captured = []

    async def reply(messages, *args, **kwargs):
        captured.append(str(messages))
        from app.services.llm import LLMResponse
        return LLMResponse({"topic": "reply", "exercise": "compare"}, "fake", "test")

    monkeypatch.setattr(provider, "generate_structured", reply)
    data = {"fen": board.fen(), "move": "g2g4", "question": "What can they play?"}
    result = asyncio.run(explain(provider, data))
    assert result["ai"] and "Qh4#" in result["answer"]
    assert board.fen() not in captured[0] and "g2g4" not in captured[0]
    assert "What can they play?" in captured[0]


@pytest.mark.engine
def test_fr17_invalid_model_content_keeps_engine_answer():
    board = chess.Board()
    for move in ("f3", "e5", "g4"):
        board.push_san(move)
    provider = FakeLLMProvider()
    provider.set_responses([{"content": {"topic": "Qxh7", "exercise": "compare"}}])
    result = asyncio.run(explain(provider, {"fen": board.fen(), "move": "d8h4", "question": "Why?"}))
    assert not result["ai"] and "Qxh7" not in result["answer"]
    assert "Qh4#" in result["answer"] and "checkmate" in result["answer"]


@pytest.mark.engine
def test_fr07_mate_takes_priority_over_small_win_chance_difference(monkeypatch):
    board = chess.Board()
    board.push_san("f3")
    board.push_san("e5")
    monkeypatch.setattr("app.services.game_tutor.evaluate_for_mover", lambda *args: {
        "played": "g4", "best": "e4", "loss": 0, "missed": False,
        "line": "2. e4", "before": {"mate_in": -2},
    })
    result = asyncio.run(explain(None, {"fen": board.fen(), "move": "g2g4", "question": "Why?"}))
    assert "close" not in result["answer"]
    assert "already" in result["answer"] and "Qh4#" in result["answer"]
