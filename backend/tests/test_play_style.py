"""FR-14. Extract observations from actual legal choices, only for the player."""
import os

import chess
import chess.engine
import pytest

from app.engine.bulk import review
from app.engine.play_style import phase, choice


def test_fr14_style_excludes_positions_without_a_real_choice():
    board = chess.Board()
    assert choice(board, board.parse_san("e4")) is None
    board.push_san("e4")
    board.push_san("d5")
    assert choice(board, board.parse_san("exd5")) == "capture"
    assert choice(board, board.parse_san("Nc3")) == "quiet"
    board.push_san("Bb5+")
    assert choice(board, board.parse_san("c6")) is None


def test_fr14_material_and_move_number_determine_phase():
    board = chess.Board()
    assert phase(board) == "opening"
    board.fullmove_number = 11
    assert phase(board) == "middle"
    assert phase(chess.Board("8/8/2k5/8/6P1/3K4/8/8 w - - 0 1")) == "end"


@pytest.mark.engine
def test_fr14_signals_count_all_player_moves_and_respect_color():
    with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"]) as engine:
        moves = "1. f3 e5 2. g4 Qh4# 0-1"
        black = review(engine, moves, "Black")["signals"]
        white = review(engine, moves, "White")["signals"]
    assert black["first"] == "e5"
    assert white["first"] == "f3"
    assert black["choices"]["check"] == 1
    assert black["areas"]["tactics"]["moves"] >= 1
    assert black["areas"]["lead"]["moves"] >= 1
    assert white["areas"]["opening"]["moves"] == 2
    assert white["areas"]["opening"]["example"]["played"] == "g4"
    assert white["areas"]["opening"]["example"]["loss"] >= 20
    assert white["areas"].get("lead") is None
