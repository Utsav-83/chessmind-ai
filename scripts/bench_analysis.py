#!/usr/bin/env python3
"""Benchmark script for analysis performance.

Runs analysis on a test game and reports wall time, time per position, and peak memory.
If docs/fixtures/bench_game.pgn exists, uses that; otherwise generates a seeded random game.
"""

import asyncio
import os
import random
import sys
import time
import tracemalloc
from pathlib import Path

import chess
import chess.pgn

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app.engine import EngineConfig, analyze_position


def load_or_generate_game() -> tuple[chess.pgn.Game, bool]:
    """Load bench game or generate a seeded random one.

    Returns:
        (game, is_representative) where is_representative is False if generated.
    """
    bench_path = Path(__file__).resolve().parent.parent / "docs" / "fixtures" / "bench_game.pgn"
    if bench_path.exists():
        with open(bench_path) as f:
            game = chess.pgn.read_game(f)
        if game:
            return game, True

    # Generate a seeded random game
    print("WARNING: docs/fixtures/bench_game.pgn not found. Using seeded random game (not representative).", file=sys.stderr)
    random.seed(42)
    board = chess.Board()
    game = chess.pgn.Game()
    game.headers["Event"] = "Benchmark"
    game.headers["White"] = "BenchPlayer"
    game.headers["Black"] = "BenchOpponent"
    game.headers["Result"] = "*"

    node = game
    for _ in range(80):  # 40 moves = 80 plies
        legal_moves = list(board.legal_moves)
        if not legal_moves:
            break
        move = random.choice(legal_moves)
        board.push(move)
        node = node.add_variation(move)

    return game, False


async def benchmark_analysis(game: chess.pgn.Game, config: EngineConfig) -> dict:
    """Run analysis on all positions in the game."""
    board = game.board()
    positions: list[tuple[int, chess.Board, str]] = []  # (ply, board_copy, played_move)

    ply = 0
    for move in game.mainline_moves():
        ply += 1
        side = "white" if board.turn == chess.WHITE else "black"
        played_move = move.uci()
        positions.append((ply, board.copy(), played_move))
        board.push(move)

    total = len(positions)
    print(f"Analyzing {total} positions...", file=sys.stderr)

    results = []
    start_time = time.perf_counter()

    for i, (ply, pos_board, played_move) in enumerate(positions):
        try:
            result = await analyze_position(pos_board, config=config)
            results.append({
                "ply": ply,
                "best_move": result.bestmove.move,
                "eval_cp": result.info.score_cp,
                "eval_mate": result.info.score_mate,
                "depth": result.info.depth,
                "nodes": result.info.nodes,
            })
        except Exception as e:
            print(f"Error at ply {ply}: {e}", file=sys.stderr)
            results.append({"ply": ply, "error": str(e)})

        # Progress
        if (i + 1) % 10 == 0:
            elapsed = time.perf_counter() - start_time
            print(f"  {i + 1}/{total} positions ({elapsed:.1f}s elapsed)", file=sys.stderr)

    wall_time = time.perf_counter() - start_time

    return {
        "wall_time_seconds": wall_time,
        "positions_analyzed": total,
        "time_per_position_seconds": wall_time / total if total > 0 else 0,
        "results": results,
    }


def format_bytes(bytes_val: int) -> str:
    """Format bytes as human-readable string."""
    for unit in ["B", "KB", "MB", "GB"]:
        if bytes_val < 1024:
            return f"{bytes_val:.1f} {unit}"
        bytes_val /= 1024
    return f"{bytes_val:.1f} TB"


async def main() -> int:
    config = EngineConfig.from_env()
    try:
        config.validate()
    except Exception as e:
        print(f"Config error: {e}", file=sys.stderr)
        return 1

    print(f"Stockfish: {config.path}", file=sys.stderr)
    print(f"Settings: depth={config.depth}, threads={config.threads}, hash={config.hash_mb}MB, multipv={config.multipv}", file=sys.stderr)

    game, is_representative = load_or_generate_game()
    print(f"Game: {game.headers.get('Event', 'Unknown')}, {game.headers.get('White', '?')} vs {game.headers.get('Black', '?')}", file=sys.stderr)
    if not is_representative:
        print("WARNING: Results not representative - using random game", file=sys.stderr)

    # Start memory tracking
    tracemalloc.start()

    # Run benchmark
    stats = await benchmark_analysis(game, config)

    # Get memory stats
    current, peak = tracemalloc.get_traced_memory()
    tracemalloc.stop()

    # Print results
    print("\n=== BENCHMARK RESULTS ===")
    print(f"Wall time:           {stats['wall_time_seconds']:.2f} seconds")
    print(f"Positions analyzed:  {stats['positions_analyzed']}")
    print(f"Time per position:   {stats['time_per_position_seconds']:.3f} seconds")
    print(f"Peak memory:         {format_bytes(peak)}")
    print(f"Current memory:      {format_bytes(current)}")
    print(f"Representative:      {'Yes' if is_representative else 'No (random game)'}")

    # Check against NFR-01 target (40-move game = 80 plies within 60 seconds)
    target_time = 60.0
    if stats['positions_analyzed'] >= 40:
        extrapolated_80 = stats['time_per_position_seconds'] * 80
        print(f"\nExtrapolated 80-ply time: {extrapolated_80:.1f} seconds")
        if extrapolated_80 <= target_time:
            print(f"NFR-01 (≤{target_time}s for 40-move game): PASS")
        else:
            print(f"NFR-01 (≤{target_time}s for 40-move game): FAIL")

    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))