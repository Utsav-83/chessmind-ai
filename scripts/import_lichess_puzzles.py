#!/usr/bin/env python3
"""
Import puzzles from Lichess database (CC0) into ChessMindAI mock catalog.
Reads .zst directly, filters by theme and rating, samples per theme,
validates with python-chess, outputs generated data file.
"""

import zstandard as zstd
import csv
import io
import chess
import chess.pgn
import random
import json
import sys
from pathlib import Path
from dataclasses import dataclass, asdict
from typing import List, Dict, Optional
from collections import defaultdict

# Target themes and counts (3 per difficulty = 9 per theme, 8 themes = 72 target)
# But we only need ~30 total, so ~3-4 per theme
THEMES = [
    "fork",
    "pin",
    "skewer",
    "backRankMate",
    "hangingPiece",
    "mateIn1",
    "mateIn2",
    "mateIn3",
    "discoveredAttack",
    "deflection",
]

# Map Lichess theme names to our internal names
THEME_MAP = {
    "fork": "fork",
    "pin": "pin",
    "skewer": "skewer",
    "backRankMate": "back_rank_mate",
    "hangingPiece": "hanging_piece",
    "mateIn1": "mate_in_n",
    "mateIn2": "mate_in_n",
    "mateIn3": "mate_in_n",
    "discoveredAttack": "discovered_attack",
    "deflection": "deflection",
}

RATING_RANGES = {
    "easy": (800, 1200),
    "medium": (1200, 1700),
    "hard": (1700, 2200),
}

TARGET_PER_THEME_PER_DIFFICULTY = 3  # 3 easy, 3 medium, 3 hard = 9 per theme
RANDOM_SEED = 42

# D9-rejected puzzle IDs (from scripts/d9_rejected_ids.txt)
D9_REJECTED_IDS = {
    "0F71x", "07mKt", "04wro", "05kaj", "04orv", "0Phf7",
    "02TFJ", "0BJad", "0LyHn",
    "0NXAX", "0Fru3", "00OLF",
    "05Ryc",
    "01eYJ", "0KpTv",
    "0M6Xh", "0PN9O", "0DmLV",
    "0LCIX", "0Aspe",
}

@dataclass
class PuzzleEntry:
    id: str
    fen: str
    solver_moves: List[str]
    engine_replies: Dict[str, str]
    themes: List[str]
    difficulty: str
    rating: int
    verification_status: str = "verified"

def parse_lichess_line(row: Dict) -> Optional[PuzzleEntry]:
    """Convert a Lichess CSV row to our PuzzleEntry format."""
    try:
        puzzle_id = row["PuzzleId"]
        
        # Skip D9-rejected puzzles
        if puzzle_id in D9_REJECTED_IDS:
            return None
        
        fen = row["FEN"]
        moves_str = row["Moves"]
        themes_str = row["Themes"]
        rating = int(row["Rating"])
        
        # Parse themes
        lichess_themes = themes_str.split(" ")
        
        # Find matching target theme
        matched_theme = None
        for lt in lichess_themes:
            if lt in THEME_MAP:
                matched_theme = THEME_MAP[lt]
                break
        
        if not matched_theme:
            return None
        
        # Determine difficulty
        difficulty = None
        for diff, (low, high) in RATING_RANGES.items():
            if low <= rating < high:
                difficulty = diff
                break
        if not difficulty:
            return None
        
        # Parse moves: FIRST move is opponent's, apply to FEN
        move_list = moves_str.split(" ")
        if len(move_list) < 2:
            return None
        
        board = chess.Board(fen)
        
        # Apply opponent's first move
        try:
            opp_move = chess.Move.from_uci(move_list[0])
            if opp_move not in board.legal_moves:
                return None
            board.push(opp_move)
        except:
            return None
        
        # Now board is the position shown to player
        player_fen = board.fen()
        
        # Player's solution moves are the rest (alternating player/engine)
        solver_moves = []
        engine_replies = {}
        
        for i, move_uci in enumerate(move_list[1:]):
            try:
                move = chess.Move.from_uci(move_uci)
                if move not in board.legal_moves:
                    return None
                
                if i % 2 == 0:  # Player's turn (0, 2, 4... after opponent's first move)
                    solver_moves.append(move_uci)
                    board.push(move)
                else:  # Engine's reply
                    engine_replies[solver_moves[-1]] = move_uci
                    board.push(move)
            except:
                return None
        
        if not solver_moves:
            return None
        
        # Verify side to move matches
        if board.turn != chess.WHITE and "w" in player_fen.split(" ")[1]:
            pass  # OK
        elif board.turn != chess.BLACK and "b" in player_fen.split(" ")[1]:
            pass  # OK
        else:
            # Actually the FEN already encodes side to move, so just trust it
            pass
        
        return PuzzleEntry(
            id=puzzle_id,
            fen=player_fen,
            solver_moves=solver_moves,
            engine_replies=engine_replies,
            themes=[matched_theme],
            difficulty=difficulty,
            rating=rating,
        )
    except Exception as e:
        return None

def validate_puzzle(entry: PuzzleEntry) -> bool:
    """Validate puzzle with python-chess: moves legal, solution plays out."""
    try:
        board = chess.Board(entry.fen)
        
        # Verify side to move
        fen_turn = entry.fen.split(" ")[1]
        if (fen_turn == "w" and board.turn != chess.WHITE) or \
           (fen_turn == "b" and board.turn != chess.BLACK):
            return False
        
        # Play through solver moves and engine replies
        for i, solver_move in enumerate(entry.solver_moves):
            move = chess.Move.from_uci(solver_move)
            if move not in board.legal_moves:
                return False
            board.push(move)
            
            # Engine reply if exists
            if solver_move in entry.engine_replies:
                engine_move = chess.Move.from_uci(entry.engine_replies[solver_move])
                if engine_move not in board.legal_moves:
                    return False
                board.push(engine_move)
        
        return True
    except:
        return False

def deduplicate_by_fen(entries: List[PuzzleEntry]) -> List[PuzzleEntry]:
    """Remove duplicate FENs, keeping first occurrence."""
    seen = set()
    result = []
    for entry in entries:
        if entry.fen not in seen:
            seen.add(entry.fen)
            result.append(entry)
    return result

def main():
    random.seed(RANDOM_SEED)
    
    input_path = Path(r"F:\Utsav\data\lichess_db_puzzle.csv.zst")
    output_path = Path(r"F:\Utsav\01fe24bca037\GenAI\ChessMindsAI\scripts\generated_puzzles.json")
    
    print(f"Reading {input_path}...")
    
    # Read and decompress
    with open(input_path, "rb") as f:
        dctx = zstd.ZstdDecompressor()
        with dctx.stream_reader(f) as reader:
            text_stream = io.TextIOWrapper(reader, encoding="utf-8")
            csv_reader = csv.DictReader(text_stream)
            
            # Collect by theme and difficulty
            buckets: Dict[str, Dict[str, List[PuzzleEntry]]] = defaultdict(lambda: defaultdict(list))
            total_read = 0
            total_parsed = 0
            total_validated = 0
            
            for row in csv_reader:
                total_read += 1
                if total_read % 100000 == 0:
                    print(f"  Read {total_read} rows...")
                
                entry = parse_lichess_line(row)
                if entry:
                    total_parsed += 1
                    if validate_puzzle(entry):
                        total_validated += 1
                        buckets[entry.themes[0]][entry.difficulty].append(entry)
    
    print(f"\nTotal rows read: {total_read}")
    print(f"Total parsed (matching themes): {total_parsed}")
    print(f"Total validated: {total_validated}")
    
    # Sample per theme per difficulty
    selected = []
    for theme in THEMES:
        mapped = THEME_MAP.get(theme, theme)
        for diff in ["easy", "medium", "hard"]:
            candidates = buckets.get(mapped, {}).get(diff, [])
            if candidates:
                sampled = random.sample(candidates, min(TARGET_PER_THEME_PER_DIFFICULTY, len(candidates)))
                selected.extend(sampled)
                print(f"  {theme} / {diff}: {len(candidates)} candidates -> {len(sampled)} selected")
            else:
                print(f"  {theme} / {diff}: 0 candidates")
    
    # Deduplicate by FEN
    selected = deduplicate_by_fen(selected)
    print(f"\nAfter deduplication: {len(selected)} puzzles")
    
    # Count per theme
    theme_counts = defaultdict(int)
    diff_counts = defaultdict(int)
    for e in selected:
        theme_counts[e.themes[0]] += 1
        diff_counts[e.difficulty] += 1
    
    print("\nPer theme:")
    for theme in sorted(theme_counts):
        print(f"  {theme}: {theme_counts[theme]}")
    print("\nPer difficulty:")
    for diff in ["easy", "medium", "hard"]:
        print(f"  {diff}: {diff_counts[diff]}")
    
    # Write output
    output_data = [asdict(e) for e in selected]
    with open(output_path, "w") as f:
        json.dump(output_data, f, indent=2)
    
    print(f"\nWritten to {output_path}")
    
    # Also show how to integrate with existing mocks
    print("\n--- Integration note ---")
    print("Add these to frontend/src/mocks/puzzles.ts PUZZLE_CATALOG array")
    print("Keep the 7 existing verified entries and 2 rejected debug ones.")

if __name__ == "__main__":
    main()