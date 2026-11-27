"""CLI for game analysis: `python -m app.cli.analyze <pgn_file>`"""

import argparse
import asyncio
import json
import sys
from dataclasses import replace
from pathlib import Path

import chess
import chess.pgn

sys.path.insert(0, str(Path(__file__).resolve().parent.parent.parent))

from app.engine import EngineConfig, analyze_position
from app.engine.math import (
    DEFAULT_K,
    DEFAULT_THRESHOLDS,
    classify_move_for_mover,
    detect_critical_moments,
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Analyze a PGN game with Stockfish",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python -m app.cli.analyze game.pgn
  python -m app.cli.analyze game.pgn --json
  python -m app.cli.analyze game.pgn --depth 18 --cp-tolerance 10
        """,
    )
    parser.add_argument("pgn_file", nargs="?", help="PGN file to analyze (or stdin if omitted)")
    parser.add_argument("--json", action="store_true", help="Output JSON instead of table")
    parser.add_argument(
        "--depth", type=int, default=None, help="Analysis depth (overrides STOCKFISH_DEPTH)"
    )
    parser.add_argument(
        "--nodes", type=int, default=None, help="Node limit (overrides STOCKFISH_NODES)"
    )
    parser.add_argument(
        "--movetime",
        type=int,
        default=None,
        help="Time limit in ms (overrides STOCKFISH_MOVETIME_MS)",
    )
    parser.add_argument(
        "--cp-tolerance",
        type=int,
        default=10,
        help="CP tolerance for golden file comparison",
    )
    return parser.parse_args()


def load_pgn(path: str | None) -> chess.pgn.Game:
    """Load PGN from file or stdin."""
    if path is None or path == "-":
        game = chess.pgn.read_game(sys.stdin)
    else:
        with Path(path).open() as f:
            game = chess.pgn.read_game(f)
    if game is None:
        raise ValueError(f"Failed to parse PGN from {path}")
    return game


async def analyze_game(game: chess.pgn.Game, config: EngineConfig) -> list[dict]:
    """Analyze all positions in a game."""
    board = game.board()
    results = []

    for move in game.mainline_moves():
        ply = board.fullmove_number * 2 - (1 if board.turn == chess.WHITE else 0)
        side = "white" if board.turn == chess.WHITE else "black"

        result = await analyze_position(board, config=config)

        results.append({
            "ply": ply,
            "fen": board.fen(),
            "side_to_move": side,
            "played_move": move.uci(),
            "san": board.san(move),
            "best_move": result.bestmove.move,
            "pv": list(result.info.pv),
            "eval_cp": result.info.score_cp,
            "eval_mate": result.info.score_mate,
            "depth": result.info.depth,
            "nodes": result.info.nodes,
        })
        board.push(move)

    return results


def format_table(results: list[dict]) -> str:
    """Format results as a human-readable table."""
    lines = []
    lines.append(
        f"{'Ply':>3}  {'Side':<5}  {'Move':<6}  {'Best':<6}  {'Eval':>8}  "
        f"{'Mate':>6}  {'Depth':>5}  {'Nodes':>10}"
    )
    lines.append("-" * 80)

    for r in results:
        eval_str = f"{r['eval_cp']}" if r["eval_cp"] is not None else "—"
        mate_str = f"#{r['eval_mate']}" if r["eval_mate"] is not None else "—"
        lines.append(
            f"{r['ply']:>3}  {r['side_to_move']:<5}  {r['san']:<6}  {r['best_move']:<6}  "
            f"{eval_str:>8}  {mate_str:>6}  {r['depth']:>5}  {r['nodes']:>10}"
        )
    return "\n".join(lines)


def enrich_with_classification(results: list[dict]) -> list[dict]:
    """Add classification and critical moments to results."""
    for r in results:
        cls = classify_move_for_mover(
            eval_before_cp=r.get("eval_cp"),
            eval_before_mate=r.get("eval_mate"),
            eval_after_cp=r.get("eval_cp"),  # approximation
            eval_after_mate=r.get("eval_mate"),
            side_to_move=r["side_to_move"],
            played_move_is_best=(r["played_move"] == r["best_move"]),
            thresholds=DEFAULT_THRESHOLDS,
            k=DEFAULT_K,
        )
        r["classification"] = {
            "label": cls.label,
            "win_prob_before": cls.win_prob_before,
            "win_prob_after": cls.win_prob_after,
            "loss": cls.loss,
            "missed_mate": cls.missed_mate,
            "allowed_mate": cls.allowed_mate,
        }

    critical = detect_critical_moments(results, DEFAULT_THRESHOLDS, DEFAULT_K)
    for r in results:
        r["is_critical"] = any(c.ply == r["ply"] for c in critical)
        if r["is_critical"]:
            c = next(c for c in critical if c.ply == r["ply"])
            r["critical_reason"] = c.reason

    return results


def format_table_with_classification(results: list[dict]) -> str:
    """Format results with classification."""
    lines = []
    lines.append(
        f"{'Ply':>3}  {'Side':<5}  {'Move':<6}  {'Class':<12}  {'Loss':>6}  {'WP%':>6}  "
        f"{'Eval':>8}  {'Crit':<12}"
    )
    lines.append("-" * 90)

    for r in results:
        cls = r.get("classification", {})
        label = cls.get("label", "?")
        loss = cls.get("loss", 0)
        wp = cls.get("win_prob_before", 50)
        eval_str = f"{r['eval_cp']}" if r["eval_cp"] is not None else "—"
        crit = r.get("critical_reason", "")
        if r.get("is_critical"):
            crit = f"{crit}!"

        lines.append(
            f"{r['ply']:>3}  {r['side_to_move']:<5}  {r['san']:<6}  {label:<12}  "
            f"{loss:>6.1f}  {wp:>6.1f}  {eval_str:>8}  {crit:<12}"
        )
    return "\n".join(lines)


async def main() -> int:
    args = parse_args()

    try:
        game = load_pgn(args.pgn_file)
    except Exception as e:
        sys.stderr.write(f"Error loading PGN: {e}\n")
        return 1

    # Build config
    config = EngineConfig.from_env()
    config = replace(
        config,
        depth=args.depth if args.depth is not None else config.depth,
        nodes=args.nodes if args.nodes is not None else config.nodes,
        movetime_ms=(
            args.movetime if args.movetime is not None else config.movetime_ms
        ),
    )

    try:
        config.validate()
    except Exception as e:
        sys.stderr.write(f"Config error: {e}\n")
        return 1

    # Analyze
    try:
        results = await analyze_game(game, config)
    except Exception as e:
        sys.stderr.write(f"Analysis error: {e}\n")
        return 1

    # Enrich
    results = enrich_with_classification(results)

    # Output
    if args.json:
        output = {
            "engine_version": results[0].get("engine_version", "unknown") if results else "unknown",
            "settings": {
                "depth": config.depth,
                "nodes": config.nodes,
                "movetime_ms": config.movetime_ms,
            },
            "positions": results,
        }
        sys.stdout.write(json.dumps(output, indent=2) + "\n")
    else:
        sys.stdout.write(format_table_with_classification(results) + "\n")

        # Summary
        total = len(results)
        accuracy = (
            sum(
                1
                for r in results
                if r.get("classification", {}).get("label") == "best"
            )
            / total
            * 100
            if total
            else 100
        )
        critical_count = sum(1 for r in results if r.get("is_critical"))
        sys.stdout.write(
            f"\nSummary: {total} plies, {accuracy:.1f}% best moves, "
            f"{critical_count} critical moments\n"
        )

    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
