"""Bounded per-game observations for the public player report (D10, D11)."""
from typing import Any

import chess


def phase(board: chess.Board) -> str:
    material = sum(
        len(board.pieces(piece, color)) * value
        for color in chess.COLORS
        for piece, value in ((chess.KNIGHT, 3), (chess.BISHOP, 3),
                             (chess.ROOK, 5), (chess.QUEEN, 9))
    )
    if material <= 20:
        return "end"
    return "opening" if board.fullmove_number <= 10 else "middle"


def choice(board: chess.Board, move: chess.Move) -> str | None:
    """Only compare checks/captures and quiet moves when both are legal."""
    if board.is_check():
        return None
    check = board.gives_check(move)
    capture = board.is_capture(move)
    forcing = check or capture
    for alternative in board.legal_moves:
        if (board.is_capture(alternative) or board.gives_check(alternative)) != forcing:
            return "check" if check else "capture" if capture else "quiet"
    return None


def observe(signals: dict[str, Any], board: chess.Board, move: chess.Move,
            item: dict[str, Any], chance: float) -> None:
    if board.fullmove_number == 1:
        signals["first"] = item["played"]
    evidence = {k: item[k] for k in ("number", "played", "best", "loss", "line")}
    kind = choice(board, move)
    if kind:
        signals["choices"][kind] += 1
        signals["examples"].setdefault(kind, evidence)

    areas = [phase(board)]
    if chance >= 80:
        areas.append("lead")
    elif 10 <= chance <= 35:
        areas.append("defense")
    if item["only"] or (item["before"].get("mate_in") and chance == 100):
        areas.append("tactics")

    for name in areas:
        area = signals["areas"].setdefault(name, {"moves": 0, "errors": 0, "loss": 0.0})
        area["moves"] += 1
        area["loss"] += item["loss"]
        if item["label"] in ("mistake", "blunder") or item["missed"]:
            area["errors"] += 1
            if "example" not in area or item["loss"] > area["example"]["loss"]:
                area["example"] = evidence
