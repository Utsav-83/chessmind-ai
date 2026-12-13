"""FR-12: verify the player's actual pre-move position."""
import asyncio
import os

import chess
import chess.engine
import pytest

from app.engine.bulk import review
from app.engine.personal_puzzles import verify


@pytest.mark.engine
def test_fr12_black_missed_mate():
    with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"]) as engine:
        result = review(engine, "1. f3 e5 2. g4 Nc6 *", "Black")
    candidate = next(c for c in result["candidates"] if c["number"] == 2)
    board = chess.Board(candidate["fen"])
    assert board.turn == chess.BLACK and board.san(chess.Move.from_uci(candidate["played"])) == "Nc6"
    puzzle = asyncio.run(verify(candidate))
    assert puzzle["line"] == ["d8h4"]
    assert puzzle["solution"] == "2...Qh4#"
    assert "checkmate on move 2" in puzzle["explanation"]
    assert puzzle["depth"] >= 18
    assert "mate_in_n" in puzzle["themes"]


@pytest.mark.engine
def test_fr12_no_puzzles_for_correct_moves():
    with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"]) as engine:
        result = review(engine, "1. f3 e5 2. g4 Qh4# 0-1", "Black")
    assert not any(c["number"] == 2 for c in result["candidates"])
