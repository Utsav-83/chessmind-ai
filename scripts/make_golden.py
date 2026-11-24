#!/usr/bin/env python3
"""Generate golden files for engine tests.

Run with Stockfish available at STOCKFISH_PATH.
Records engine version and settings inside the golden file.
Regeneration command is documented at the top of each golden file.

Usage:
    python scripts/make_golden.py
"""

import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

import asyncio
import chess

from app.engine import EngineConfig, analyze_position


# Golden test positions
GOLDEN_POSITIONS = [
    {
        "name": "qxf7_mate",
        "description": "Qxf7# 7-ply game from valid_mate.pgn",
        "pgn": "[Event \"Test Mate\"]\n[Site \"Test\"]\n[Date \"2023.01.01\"]\n[Round \"1\"]\n[White \"Player1\"]\n[Black \"Player2\"]\n[Result \"1-0\"]\n\n1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0",
        "plies_to_analyze": [1, 2, 3, 4, 5, 6, 7],
    },
    {
        "name": "fools_mate",
        "description": "Fool's mate: 1. f3 e5 2. g4 Qh4#",
        "pgn": "[Event \"Fool's Mate\"]\n[Site \"Test\"]\n[Date \"2023.01.01\"]\n[Round \"1\"]\n[White \"White\"]\n[Black \"Black\"]\n[Result \"0-1\"]\n\n1. f3 e5 2. g4 Qh4# 0-1",
        "plies_to_analyze": [1, 2, 3, 4],
    },
    {
        "name": "mate_swing",
        "description": "Position where a move changes mate-in-3 to mate-in-1 against",
        "fen": "7k/5Q2/6K1/8/8/8/8/8 b - - 0 1",
        "plies_to_analyze": [1],
        "side_to_move": "black",
    },
    {
        "name": "quiet_equal",
        "description": "Quiet equal position after 1. e4 e5 2. Nf3 Nc6",
        "pgn": "[Event \"Quiet\"]\n[Site \"Test\"]\n[Date \"2023.01.01\"]\n[Round \"1\"]\n[White \"White\"]\n[Black \"Black\"]\n[Result \"*\"]\n\n1. e4 e5 2. Nf3 Nc6 *",
        "plies_to_analyze": [1, 2, 3, 4],
    },
]


async def analyze_pgn_positions(pgn: str, config: EngineConfig, plies: list[int]) -> list[dict]:
    """Analyze specific plies in a PGN game."""
    game = chess.pgn.read_game(pgn.splitlines())
    if game is None:
        raise ValueError("Failed to parse PGN")

    board = game.board()
    results = []

    for move in game.mainline_moves():
        ply = board.fullmove_number * 2 - (1 if board.turn == chess.WHITE else 0)
        if ply in plies:
            result = await analyze_position(board, config=config)
            results.append({
                "ply": ply,
                "fen": board.fen(),
                "side_to_move": "white" if board.turn == chess.WHITE else "black",
                "played_move": move.uci(),
                "best_move": result.bestmove.move,
                "pv": list(result.info.pv),
                "eval_cp": result.info.score_cp,
                "eval_mate": result.info.score_mate,
                "depth": result.info.depth,
                "nodes": result.info.nodes,
            })
        board.push(move)

    return results


async def analyze_fen_position(fen: str, config: EngineConfig, side: str) -> dict:
    """Analyze a single FEN position."""
    board = chess.Board(fen)
    if side == "black":
        board.turn = chess.BLACK
    result = await analyze_position(board, config=config)
    return {
        "fen": fen,
        "side_to_move": side,
        "best_move": result.bestmove.move,
        "pv": list(result.info.pv),
        "eval_cp": result.info.score_cp,
        "eval_mate": result.info.score_mate,
        "depth": result.info.depth,
        "nodes": result.info.nodes,
    }


async def main() -> None:
    config = EngineConfig.from_env()
    config.validate()

    print(f"Using Stockfish: {config.path}")
    print(f"Settings: depth={config.depth}, threads={config.threads}, hash={config.hash_mb}MB, multipv={config.multipv}")

    # Test engine version
    board = chess.Board()
    result = await analyze_position(board, config=config, depth=1)
    engine_version = result.engine_id_name
    print(f"Engine version: {engine_version}")

    golden_dir = Path(__file__).resolve().parent.parent / "backend" / "tests" / "golden"
    golden_dir.mkdir(exist_ok=True)

    for pos in GOLDEN_POSITIONS:
        print(f"\nGenerating golden for: {pos['name']}")

        if "pgn" in pos:
            analyses = await analyze_pgn_positions(pos["pgn"], config, pos["plies_to_analyze"])
        else:
            analysis = await analyze_fen_position(pos["fen"], config, pos.get("side_to_move", "white"))
            analyses = [analysis]

        # Classify moves using math module
        from app.engine.math import classify_move_for_mover, DEFAULT_THRESHOLDS, DEFAULT_K

        classified = []
        for a in analyses:
            cls = classify_move_for_mover(
                eval_before_cp=a.get("eval_cp"),
                eval_before_mate=a.get("eval_mate"),
                eval_after_cp=a.get("eval_cp"),  # approximation
                eval_after_mate=a.get("eval_mate"),
                side_to_move=a["side_to_move"],
                played_move_is_best=(a["played_move"] == a["best_move"]),
                thresholds=DEFAULT_THRESHOLDS,
                k=DEFAULT_K,
            )
            a["classification"] = {
                "label": cls.label,
                "win_prob_before": cls.win_prob_before,
                "win_prob_after": cls.win_prob_after,
                "loss": cls.loss,
                "missed_mate": cls.missed_mate,
                "allowed_mate": cls.allowed_mate,
            }
            classified.append(a)

        # Detect critical moments
        from app.engine.math import detect_critical_moments
        critical = detect_critical_moments(classified, DEFAULT_THRESHOLDS, DEFAULT_K)

        golden_data = {
            "metadata": {
                "engine_version": engine_version,
                "engine_path": config.path,
                "settings": {
                    "depth": config.depth,
                    "nodes": config.nodes,
                    "movetime_ms": config.movetime_ms,
                    "threads": config.threads,
                    "hash_mb": config.hash_mb,
                    "multipv": config.multipv,
                },
                "math_constants": {
                    "k": DEFAULT_K,
                    "thresholds": {
                        "best": DEFAULT_THRESHOLDS.best,
                        "good": DEFAULT_THRESHOLDS.good,
                        "inaccuracy": DEFAULT_THRESHOLDS.inaccuracy,
                        "mistake": DEFAULT_THRESHOLDS.mistake,
                        "blunder": DEFAULT_THRESHOLDS.blunder,
                    },
                },
                "generated_by": "scripts/make_golden.py",
                "regeneration_command": "python scripts/make_golden.py",
            },
            "positions": classified,
            "critical_moments": [
                {
                    "ply": c.ply,
                    "reason": c.reason,
                    "loss": c.loss,
                    "eval_before_cp": c.eval_before_cp,
                    "eval_after_cp": c.eval_after_cp,
                }
                for c in critical
            ],
        }

        output_file = golden_dir / f"{pos['name']}.json"
        with open(output_file, "w") as f:
            json.dump(golden_data, f, indent=2)

        print(f"  Written to {output_file}")
        print(f"  Positions: {len(classified)}, Critical moments: {len(critical)}")

    print("\nDone! Golden files generated.")


if __name__ == "__main__":
    asyncio.run(main())