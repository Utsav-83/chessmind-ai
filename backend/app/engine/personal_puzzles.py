"""Verify one position from a server-owned Stockfish review (FR-12)."""
import asyncio
import json
import sys

import chess

from app.services.puzzle import detect_themes, verify_puzzle_position


async def verify(candidate: dict) -> dict | None:
    board = chess.Board(candidate["fen"])
    played = board.parse_uci(candidate["played"])
    result = await verify_puzzle_position(board.fen())
    if not result.verified or not result.solution_json or result.depth < 18:
        return None
    solution = result.solution_json
    moves = solution["solver_moves"]
    if not moves or moves[0] == played.uci():
        return None
    line = []
    current = board.copy()
    hints = []
    for index, uci in enumerate(moves):
        if index:
            reply = solution["engine_replies"].get(moves[index-1])
            if not reply or not current.is_legal(chess.Move.from_uci(reply)):
                return None
            current.push_uci(reply)
            line.append(reply)
        move = chess.Move.from_uci(uci)
        if not current.is_legal(move):
            return None
        piece = chess.piece_name(current.piece_type_at(move.from_square))
        hints.append([f"Look for a {piece} move.", f"Start from {uci[:2]}.",
                      f"Play {current.san(move)}."])
        current.push(move)
        line.append(uci)
    themes = list(detect_themes(board))
    explanation = (f"The verified line ends in checkmate on move {current.fullmove_number - int(current.turn)}."
                   if current.is_checkmate() else
                   "Stockfish found a winning continuation with a clear advantage over the alternatives.")
    if candidate["loss"] > 0:
        explanation += f" Your original move cost about {candidate['loss']:.1f} points of win chance in the game review."
    return {"explanation": explanation, "fen": board.fen(), "played": board.san(played), "number": board.fullmove_number,
            "themes": themes or ["calculation"], "difficulty": result.difficulty,
            "depth": result.depth, "line": line, "hints": hints,
            "solution": board.variation_san([chess.Move.from_uci(m) for m in line])}


if __name__ == "__main__":
    print(json.dumps(asyncio.run(verify(json.load(sys.stdin)))))
