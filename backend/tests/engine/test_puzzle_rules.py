"""Deterministic rule-based puzzle theme checks (D10)."""

import chess

from app.services.puzzle import detect_themes, is_candidate_label


def test_FR_12_hanging_piece_theme_is_detected() -> None:
    board = chess.Board("q5k1/8/8/8/8/8/8/R5K1 w - - 0 1")
    assert "hanging_piece" in detect_themes(board)


def test_FR_12_fork_theme_is_detected() -> None:
    board = chess.Board("1r3qk1/8/8/4N3/8/8/8/6K1 w - - 0 1")
    assert "fork" in detect_themes(board)


def test_FR_12_pin_theme_is_detected() -> None:
    board = chess.Board("4k3/4n3/8/8/8/8/8/4R1K1 w - - 0 1")
    assert "pin" in detect_themes(board)


def test_FR_12_back_rank_mate_theme_is_detected() -> None:
    board = chess.Board("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1")
    assert "back_rank_mate" in detect_themes(board)


def test_FR_12_mate_in_n_theme_is_detected() -> None:
    board = chess.Board("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1")
    assert "mate_in_n" in detect_themes(board)


def test_FR_12_king_safety_theme_is_detected() -> None:
    board = chess.Board("4k3/4r3/8/8/8/8/8/4K3 w - - 0 1")
    assert "king_safety" in detect_themes(board)


def test_FR_12_endgame_theme_is_detected() -> None:
    board = chess.Board("8/8/4k3/8/8/4K3/4P3/8 w - - 0 1")
    assert "endgame" in detect_themes(board)


def test_FR_12_fallback_theme_is_detected() -> None:
    assert detect_themes(chess.Board()) == ("fallback",)


def test_FR_12_only_mistakes_blunders_and_missed_mates_are_candidates() -> None:
    assert is_candidate_label("mistake")
    assert is_candidate_label("blunder")
    assert is_candidate_label("good", missed_mate=True)
    assert not is_candidate_label("inaccuracy")
