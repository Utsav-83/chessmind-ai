import chess
import pytest
from app.engine.local_report import report


@pytest.mark.engine
def test_fr04_real_loss_mate_and_continuity():
    moves = ["f2f3", "e7e5", "g2g4", "d8h4"]
    rows = report(chess.STARTING_FEN, moves, 0)
    assert len(rows) == 4
    assert rows[2]["label"] == "blunder" and rows[2]["eval_loss"] >= 20
    assert rows[3]["best_move"] == "d8h4" and rows[3]["label"] == "best"
    assert rows[2]["eval_after"] == rows[3]["eval_before"]
    assert rows[3]["pv"][0] == "Qh4#"
    assert rows[3]["eval_after"]["cp"] < 0


def test_fr04_illegal_input():
    with pytest.raises(ValueError):
        report(chess.STARTING_FEN, ["e2e6"], 0)
