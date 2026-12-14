"""FR-08/FR-14. Repertoire positions must use legal standard-start games."""
import os

import chess.engine
import pytest

from app.engine.bulk import opening_moves, parse_game, review


def test_fr08_movelists_preserve_castling_and_stop_at_move_ten():
    moves = "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 c4"
    assert opening_moves(parse_game(moves)) == moves.split()[:20]
    assert opening_moves(parse_game("1. e4 (1. d4 d5) e5 2. Nf3 *")) == ["e4", "e5", "Nf3"]
    assert opening_moves(parse_game("1. e5 *")) == []
    assert opening_moves(parse_game('[SetUp "1"]\n[FEN "8/8/2k5/8/6P1/3K4/8/8 w - - 0 1"]\n\n1. g5 *')) == []


@pytest.mark.engine
def test_fr14_review_includes_both_sides_and_only_players_opening_errors():
    with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"]) as engine:
        row = review(engine, "1. f3 e5 2. g4 Qh4# 0-1", "White")
    assert row["openingMoves"] == ["f3", "e5", "g4", "Qh4#"]
    assert row["openingErrors"][-1]["played"] == "g4"
    assert all(e["played"] in ("f3", "g4") for e in row["openingErrors"])
