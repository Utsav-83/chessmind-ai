"""Single-game Stockfish worker for the public career report. JSON over stdin/stdout."""
from __future__ import annotations

import io
import json
import os
import sys
from typing import Any

import chess
import chess.engine
import chess.pgn

from app.engine.play_style import observe
from app.engine.math import classify_move_for_mover, win_probability

DEPTH = 16
SECONDS = 0.14
DEEP_SECONDS = 0.45


class QuietGame(chess.pgn.GameBuilder):
    def handle_error(self, error: Exception) -> None:
        self.game.errors.append(error)


def parse_game(text: str) -> chess.pgn.Game | None:
    try:
        game = chess.pgn.read_game(io.StringIO(text), Visitor=QuietGame)
        if not game or game.errors or not game.variations:
            return None
        board = game.board()
        if type(board) is not chess.Board or board.chess960 or not board.is_valid():
            return None
        for move in game.mainline_moves():
            if not board.is_legal(move) or board.is_game_over():
                return None
            board.push(move)
        return game
    except (ValueError, IndexError, KeyError, RecursionError):
        return None


def opening_moves(game: chess.pgn.Game | None) -> list[str]:
    """Keep only the main line through Black's tenth move from the standard start."""
    if game is None or game.board().fen() != chess.STARTING_FEN:
        return []
    board = game.board()
    moves = []
    for move in game.mainline_moves():
        moves.append(board.san(move))
        board.push(move)
        if len(moves) == 20:
            break
    return moves


def analyze(engine: chess.engine.SimpleEngine, board: chess.Board, deep: bool, lines: int) -> list:
    if board.is_game_over():
        return []
    limit = chess.engine.Limit(depth=DEPTH + (4 if deep else 0),
                               time=DEEP_SECONDS if deep else SECONDS)
    return engine.analyse(board, limit, multipv=lines)


def score(info: dict) -> dict:
    value = info["score"].white()
    return {"mate_in": value.mate()} if value.is_mate() else {"cp": value.score()}


def chance_for_mover(value: dict, side: str) -> float:
    return win_probability(value.get("cp"), value.get("mate_in"), side)


def evaluate_for_mover(board: chess.Board, move: chess.Move, side: str,
                       before: list, after: list) -> dict[str, Any]:
    first = before[0]
    pv = first["pv"][:6]
    start = score(first)
    best = pv[0] == move
    if after:
        end = score(after[0])
        eval_cp = end.get("cp")
    else:
        final = board.copy()
        final.push(move)
        end = {"result": final.result()}
        # Use the known terminal outcome only for the probability calculation.
        eval_cp = {"1-0": 10000, "0-1": -10000, "1/2-1/2": 0}[end["result"]]
    result = classify_move_for_mover(start.get("cp"), start.get("mate_in"),
                                     eval_cp, end.get("mate_in"), side, best)
    missed = ("mate_in" in start and result.win_prob_before == 100
              and result.win_prob_after < 100 and not best)
    only = (len(before) > 1 and
            result.win_prob_before - chance_for_mover(score(before[1]), side) >= 20)
    return {"number": board.fullmove_number, "played": board.san(move),
            "best": board.san(pv[0]), "line": board.variation_san(pv),
            "depth": first["depth"], "before": start, "after": end,
            "label": result.label, "loss": 0 if best else max(0, result.loss),
            "missed": missed, "only": only}


def review(engine: chess.engine.SimpleEngine, text: str, color: str) -> dict | None:
    game = parse_game(text)
    if game is None or color not in ("White", "Black"):
        return None
    board = game.board()
    turns = []
    candidates = []
    opening_errors = []
    signals = {"choices": {"check": 0, "capture": 0, "quiet": 0}, "areas": {}, "examples": {}}
    moves = list(game.mainline_moves())
    for index, move in enumerate(moves):
        if board.turn == (color == "White"):
            following = board.copy()
            following.push(move)
            for deep in (False, True):
                before = analyze(engine, board, deep, 2)
                after = analyze(engine, following, deep, 1)
                item = evaluate_for_mover(board, move, color.lower(), before, after)
                if item["loss"] < 15 and not item["missed"] and (not item["only"] or item["played"] == item["best"]):
                    break
            observe(signals, board, move, item, chance_for_mover(item["before"], color.lower()),
                    moves[index+1] if index+1 < len(moves) else None)
            if item["missed"] or item["label"] in ("mistake", "blunder"):
                if board.fullmove_number <= 10:
                    opening_errors.append({key: item[key] for key in ("number", "played", "best", "line", "loss")})
                candidates.append({"fen": board.fen(), "played": move.uci(),
                                   "chance": chance_for_mover(item["before"], color.lower()),
                                   **{k: item[k] for k in ("number", "loss", "missed", "only")}})
            turns.append(item)
        board.push(move)
    if not turns:
        return None
    return {"engine": engine.id["name"], "moves": len(turns), "signals": signals, "candidates": candidates,
            "openingMoves": opening_moves(game), "openingErrors": opening_errors,
            "settings": {"depth": DEPTH, "seconds": SECONDS, "deepSeconds": DEEP_SECONDS,
                         "threads": 1, "hash": 64},
            "loss": sum(t["loss"] for t in turns),
            "mistakes": sum(t["label"] == "mistake" for t in turns),
            "inaccuracies": sum(t["label"] == "inaccuracy" for t in turns),
            "blunders": sum(t["label"] == "blunder" for t in turns),
            "missed": sum(t["missed"] for t in turns),
            "moments": sorted(turns, key=lambda t: (t["missed"], t["loss"]), reverse=True)[:3]}


if __name__ == "__main__":
    source = json.loads(sys.stdin.buffer.read())
    if "openings" in source:
        print(json.dumps([opening_moves(parse_game(text)) for text in source["openings"]]))
        sys.exit(0)
    with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"], timeout=10) as sf:
        sf.configure({"Threads": 1, "Hash": 64})
        print(json.dumps(review(sf, source["pgn"], source["color"])))
