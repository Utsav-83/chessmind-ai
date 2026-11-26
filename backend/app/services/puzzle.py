"""Puzzle candidate rules and Stockfish verification."""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Literal, TypedDict

import chess

from app.engine import AnalysisResult, EngineConfig, EngineInfo, analyze_position, win_probability

PuzzleTheme = Literal[
    "hanging_piece",
    "fork",
    "pin",
    "back_rank_mate",
    "mate_in_n",
    "king_safety",
    "endgame",
    "fallback",
]
RejectionReason = Literal["ambiguous", "not_winning", "unstable", "illegal_solution"]

MATERIAL_POINTS = {
    chess.QUEEN: 9,
    chess.ROOK: 5,
    chess.BISHOP: 3,
    chess.KNIGHT: 3,
}


@dataclass(frozen=True)
class PuzzleVerification:
    verified: bool
    reason: RejectionReason | None
    solution_json: dict[str, object] | None
    difficulty: Literal["easy", "medium", "hard"] | None
    depth: int
    engine_version: str


class PuzzleSolution(TypedDict):
    solver_moves: list[str]
    engine_replies: dict[str, str]


class VerifiedPayload(TypedDict):
    solution: PuzzleSolution
    difficulty: Literal["easy", "medium", "hard"]


def is_candidate_label(label: str, missed_mate: bool = False) -> bool:
    return missed_mate or label in {"mistake", "blunder"}


def has_back_rank_mate(board: chess.Board) -> bool:
    mating_rank = 7 if board.turn == chess.WHITE else 0
    for move in board.legal_moves:
        if chess.square_rank(move.to_square) != mating_rank:
            continue
        board.push(move)
        is_mate = board.is_checkmate()
        board.pop()
        if is_mate:
            return True
    return False


def has_mate_in_one(board: chess.Board) -> bool:
    for move in board.legal_moves:
        board.push(move)
        is_mate = board.is_checkmate()
        board.pop()
        if is_mate:
            return True
    return False


def has_fork(board: chess.Board) -> bool:
    mover = board.turn
    for move in list(board.legal_moves):
        board.push(move)
        moved_piece = board.piece_at(move.to_square)
        if moved_piece is not None:
            targets = board.attacks(move.to_square)
            attacked = 0
            for square in board.pieces(chess.KING, not mover):
                if square in targets:
                    attacked += 1
            for piece_type in (chess.QUEEN, chess.ROOK, chess.BISHOP, chess.KNIGHT):
                for square in board.pieces(piece_type, not mover):
                    if square in targets:
                        attacked += 1
            board.pop()
            if attacked >= 2:
                return True
        else:
            board.pop()
    return False


def has_hanging_piece(board: chess.Board) -> bool:
    mover = board.turn
    for move in board.legal_moves:
        if not board.is_capture(move):
            continue
        victim = board.piece_at(move.to_square)
        if victim is None or victim.piece_type == chess.PAWN:
            continue
        defenders = board.attackers(not mover, move.to_square)
        if not defenders:
            return True
    return False


def has_pin(board: chess.Board) -> bool:
    enemy = not board.turn
    return any(
        board.is_pinned(enemy, square)
        for piece_type in (chess.QUEEN, chess.ROOK, chess.BISHOP, chess.KNIGHT)
        for square in board.pieces(piece_type, enemy)
    )


def has_king_safety_issue(board: chess.Board) -> bool:
    king_square = board.king(board.turn)
    if king_square is None:
        return False
    enemy = not board.turn
    if board.is_attacked_by(enemy, king_square):
        return True
    near_king = chess.SquareSet(chess.BB_KING_ATTACKS[king_square])
    return sum(board.is_attacked_by(enemy, square) for square in near_king) >= 3


def is_endgame(board: chess.Board) -> bool:
    material = sum(
        points * len(board.pieces(piece_type, color))
        for color in chess.COLORS
        for piece_type, points in MATERIAL_POINTS.items()
    )
    return material <= 20


def detect_themes(board: chess.Board) -> tuple[PuzzleTheme, ...]:
    """Return every supported rule-based theme present in a position."""
    themes: list[PuzzleTheme] = []
    if has_hanging_piece(board):
        themes.append("hanging_piece")
    if has_fork(board):
        themes.append("fork")
    if has_pin(board):
        themes.append("pin")
    if has_back_rank_mate(board):
        themes.append("back_rank_mate")
    if has_mate_in_one(board):
        themes.append("mate_in_n")
    if has_king_safety_issue(board):
        themes.append("king_safety")
    if is_endgame(board):
        themes.append("endgame")
    return tuple(themes) if themes else ("fallback",)


def primary_theme(board: chess.Board) -> PuzzleTheme:
    return detect_themes(board)[0]


def _score_for_side(info: EngineInfo, side_to_move: Literal["white", "black"]) -> float:
    return win_probability(info.score_cp, info.score_mate, side_to_move)


def _legal_pv(board: chess.Board, moves: tuple[str, ...]) -> bool:
    current = board.copy(stack=False)
    try:
        for uci in moves:
            move = chess.Move.from_uci(uci)
            if move not in current.legal_moves:
                return False
            current.push(move)
        return True
    except ValueError:
        return False


def _assess_result(
    board: chess.Board,
    result: AnalysisResult,
    side_to_move: Literal["white", "black"],
) -> tuple[bool, RejectionReason | None, str | None, VerifiedPayload | None]:
    best_move = result.bestmove.move
    try:
        parsed_best = chess.Move.from_uci(best_move)
    except ValueError:
        return False, "illegal_solution", None, None
    if parsed_best not in board.legal_moves:
        return False, "illegal_solution", None, None

    lines = result.variations or (result.info,)
    scored = [
        (info, _score_for_side(info, side_to_move))
        for info in lines
        if info.pv and _legal_pv(board, info.pv)
    ]
    if not scored:
        return False, "illegal_solution", None, None
    scored.sort(key=lambda item: item[1], reverse=True)
    best_info, best_wp = scored[0]
    if best_info.pv[0] != best_move:
        return False, "illegal_solution", None, None
    winning = best_wp >= 70.0
    if not winning:
        return False, "not_winning", best_move, None

    legal_moves = list(board.legal_moves)
    if len(scored) >= 2:
        best_mate = best_info.score_mate
        second_mate = scored[1][0].score_mate
        side_mates = best_mate is not None and (
            (best_mate > 0) == (side_to_move == "white")
        )
        second_is_mate_for_side = second_mate is not None and (
            (second_mate > 0) == (side_to_move == "white")
        )
        unique = best_wp - scored[1][1] >= 15.0 or (side_mates and not second_is_mate_for_side)
    else:
        unique = len(legal_moves) == 1
    if not unique:
        return False, "ambiguous", best_move, None

    pv = list(best_info.pv)
    line_board = board.copy(stack=False)
    solver_moves: list[str] = []
    engine_replies: dict[str, str] = {}
    for index in range(0, min(len(pv), 6), 2):
        solver_uci = pv[index]
        solver_move = chess.Move.from_uci(solver_uci)
        if solver_move not in line_board.legal_moves:
            return False, "illegal_solution", None, None
        solver_moves.append(solver_uci)
        line_board.push(solver_move)
        if line_board.is_game_over():
            break
        if index + 1 < len(pv):
            reply_uci = pv[index + 1]
            reply_move = chess.Move.from_uci(reply_uci)
            if reply_move not in line_board.legal_moves:
                return False, "illegal_solution", None, None
            engine_replies[solver_uci] = reply_uci
            line_board.push(reply_move)
            if line_board.is_game_over():
                break

    if not solver_moves:
        return False, "illegal_solution", None, None

    mate_in_one = best_info.score_mate == (1 if side_to_move == "white" else -1)
    best_move_obj = chess.Move.from_uci(best_move)
    if mate_in_one or board.is_capture(best_move_obj):
        difficulty: Literal["easy", "medium", "hard"] = "easy"
    elif len(solver_moves) >= 3 or not board.is_capture(best_move_obj):
        difficulty = "hard"
    else:
        difficulty = "medium"

    solution: PuzzleSolution = {"solver_moves": solver_moves, "engine_replies": engine_replies}
    return True, None, best_move, {"solution": solution, "difficulty": difficulty}


async def verify_puzzle_position(
    fen: str,
    config: EngineConfig | None = None,
) -> PuzzleVerification:
    """Verify a candidate at depth 18 and 22 with three engine lines."""
    try:
        board = chess.Board(fen)
    except ValueError:
        return PuzzleVerification(False, "illegal_solution", None, None, 22, "unknown")
    if not board.is_valid() or board.is_game_over():
        return PuzzleVerification(False, "illegal_solution", None, None, 22, "unknown")

    base_config = config or EngineConfig.from_env()
    multi_config = replace(base_config, multipv=3)
    depth_results = []
    for depth in (18, 22):
        result = await analyze_position(board, config=multi_config, depth=depth)
        side: Literal["white", "black"] = "white" if board.turn else "black"
        assessment = _assess_result(board, result, side)
        depth_results.append((depth, result, assessment))

    (_depth18, first, first_assessment), (depth22, second, second_assessment) = depth_results
    first_verified, _first_reason, first_move, first_payload = first_assessment
    second_verified, second_reason, second_move, second_payload = second_assessment
    engine_version = second.engine_id_name
    if first_verified != second_verified or (first_verified and first_move != second_move):
        return PuzzleVerification(False, "unstable", None, None, depth22, engine_version)
    if not second_verified:
        return PuzzleVerification(
            False,
            second_reason,
            None,
            None,
            depth22,
            engine_version,
        )

    payload = second_payload or first_payload
    if payload is None:
        return PuzzleVerification(False, "illegal_solution", None, None, depth22, engine_version)
    return PuzzleVerification(
        True,
        None,
        dict(payload["solution"]),
        payload["difficulty"],
        depth22,
        engine_version,
    )
