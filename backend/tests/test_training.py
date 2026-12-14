"""FR-04/13/17. Real engine tests on known positions."""
import chess
import pytest
from app.engine.training import train


@pytest.mark.engine
def test_fr13_hints_reveal_only_the_requested_information():
    b = chess.Board()
    for san in ["f3", "e5", "g4"]:
        b.push_san(san)
    assert train(b.fen(), "hint1") == {"hint": "Look for a queen move."}
    assert train(b.fen(), "hint2") == {"hint": "Start from d8."}
    assert train(b.fen(), "hint3")["arrow"] == "d8h4"
    result = train(b.fen(), "d8h4")
    assert result["good"] and result["end"] == "0-1" and not result["reply"]


@pytest.mark.engine
def test_fr04_can_play_a_different_move_and_receive_legal_stockfish_reply():
    b = chess.Board()
    for san in ["f3", "e5"]:
        b.push_san(san)
    result = train(b.fen(), "g2g4")
    assert not result["good"] and result["reply"] == "Qh4#" and result["end"] == "0-1"
    result = train(b.fen(), "e2e4")
    b.push_san("e4")
    b.push_san(result["reply"])
    assert b.fen() == result["fen"]


def test_fr13_rejects_illegal_moves():
    with pytest.raises(ValueError):
        train(chess.STARTING_FEN, "e2e5")
