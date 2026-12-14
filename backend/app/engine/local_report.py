"""FR-04. Local game reports for the development website."""
import json
import os
import sys

import chess
import chess.engine

from app.engine.bulk import evaluate_for_mover, score


def report(fen: str, moves: list[str], start: int) -> list[dict]:
    board = chess.Board(fen)
    if not board.is_valid() or not 0 <= start < len(moves) <= 1024:
        raise ValueError("Invalid game")
    for uci in moves[:start]:
        board.push_uci(uci)
    line = []
    for uci in moves[start:start+16]:
        if board.is_game_over() or uci == "0000":
            raise ValueError("Invalid continuation")
        line.append(board.push_uci(uci))
    for _ in line:
        board.pop()
    rows = []
    with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"], timeout=6) as engine:
        def check():
            if board.is_game_over():
                return []
            # Fresh hash per position makes shared batch boundaries reproducible.
            return engine.analyse(board, chess.engine.Limit(depth=16, nodes=45000),
                                  multipv=1, game=object())

        before = check()
        for ply, move in enumerate(line, start+1):
            prior = board.copy()
            board.push(move)
            after = check()
            item = evaluate_for_mover(prior, move, chess.COLOR_NAMES[prior.turn], before, after)
            first = before[0]
            pv = []
            copy = prior.copy()
            for step in first["pv"][:8]:
                pv.append(copy.san(step))
                copy.push(step)
            end = score(after[0]) if after else {
                "cp": {"1-0": 10000, "0-1": -10000, "1/2-1/2": 0}[board.result()]}
            rows.append(dict(ply=ply, fen=prior.fen(), played_move=move.uci(),
                             eval_before=dict(perspective="white", **score(first)),
                             eval_after=dict(perspective="white", **end),
                             eval_loss=item["loss"], label=item["label"],
                             best_move=first["pv"][0].uci(), pv=pv, depth=item["depth"],
                             nodes=first.get("nodes"), is_critical=item["loss"] >= 10 or item["missed"]))
            before = after
    return rows


if __name__ == "__main__":
    data = json.load(sys.stdin)
    print(json.dumps(report(data["fen"], data["moves"], data["start"])))
