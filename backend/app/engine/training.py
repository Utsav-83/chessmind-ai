"""Local FR-04/13 training. No account data or model calls."""
import json
import os
import sys

import chess
import chess.engine

from app.engine.bulk import analyze, evaluate_for_mover


def train(fen: str, action: str, target: str = "") -> dict:
    board = chess.Board(fen)
    if not board.is_valid() or board.is_game_over():
        raise ValueError("Position cannot be played")
    hint = action in ("hint1", "hint2", "hint3")
    move = None if hint else board.parse_uci(action)
    if not hint and (not move or not board.is_legal(move)):
        raise ValueError("Illegal move")
    with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"], timeout=5) as engine:
        before = analyze(engine, board, True, 1)
        if hint:
            best = board.parse_san(target) if target else before[0]["pv"][0]
            if not best or not board.is_legal(best):
                raise ValueError("Invalid hint")
            if action == "hint1":
                piece = chess.piece_name(board.piece_type_at(best.from_square))
                return {"hint": f"Look for a {piece} move."}
            if action == "hint2":
                return {"hint": f"Start from {chess.square_name(best.from_square)}."}
            return {"hint": f"Try {board.san(best)}.", "arrow": best.uci()}
        following = board.copy()
        following.push(move)
        after = analyze(engine, following, True, 1)
    facts = evaluate_for_mover(board, move, chess.COLOR_NAMES[board.turn], before, after)
    reply = ""
    if after:
        response = after[0]["pv"][0]
        reply = following.san(response)
        following.push(response)
    return {**facts, "good": facts["loss"] < 5 and not facts["missed"],
            "reply": reply, "fen": following.fen(), "end": following.result(),
            "continuation": following.variation_san(after[0]["pv"][1:5]) if after else ""}


if __name__ == "__main__":
    try:
        data = json.load(sys.stdin)
        print(json.dumps(train(data["fen"], data["action"], data.get("target", ""))))
    except Exception:
        print(json.dumps({"error": "engine"}))
