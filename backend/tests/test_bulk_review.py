"""Phase 3A analysis runs without a database or a network."""
import io
import os
import chess.engine
import chess.pgn
import pytest

from app.engine.bulk import review, parse_game


def test_fr04_excludes_broken_or_empty_games():
    assert parse_game("1. e5 *") is None
    assert parse_game("*") is None
    assert parse_game("1. e4 e5 *") is not None


@pytest.mark.engine
def test_fr04_fr05_fr06_bulk_black_legal_lines_and_mate():
    text = "1. f3 e5 2. g4 Qh4# 0-1"
    with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"]) as engine:
        result = review(engine, text, "Black")
        assert result["moves"] == 2
        assert result["engine"] == engine.id["name"]
        assert result["moments"][0]["loss"] == 0
        white = review(engine, text, "White")
        assert white["blunders"] >= 1
        assert white["moments"][0]["played"] == "g4"
        assert white["moments"][0]["after"]["mate_in"] < 0
        for side, data in (("Black",result),("White",white)):
            for moment in data["moments"]:
                game = chess.pgn.read_game(io.StringIO(text))
                board = game.board()
                for move in game.mainline_moves():
                    if board.fullmove_number == moment["number"] and board.turn == (side == "White"):
                        assert board.san(move) == moment["played"]
                        assert board.parse_san(moment["best"]) in board.legal_moves
                        break
                    board.push(move)
