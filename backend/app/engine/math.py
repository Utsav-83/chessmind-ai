"""Pure analysis math functions.

All functions are deterministic, have no I/O, and are fully typed.
Scores are from White's perspective per AGENTS.md rule 4.
Mover-perspective conversions live in functions ending in _for_mover.
"""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Literal

# Win probability formula from D4: wp(cp) = 50 + 50 * (2 / (1 + exp(-k * cp)) - 1)
# This maps cp=0 to 50%, cp=+inf to 100%, cp=-inf to 0%.
# k=0.00368208 is the Lichess fit constant (configurable).
DEFAULT_K = 0.00368208

# Classification thresholds (D4) in win-probability points (mover's perspective).
# Loss = wp_before - wp_after (positive = player lost winning chances).
# These are STARTING values per D4; a snapshot is stored with each analysis.
@dataclass(frozen=True)
class LabelThresholds:
    best: float = 1.0      # loss < 1 (or played move == engine best)
    good: float = 5.0      # loss < 5
    inaccuracy: float = 10.0  # loss < 10
    mistake: float = 20.0   # loss < 20
    blunder: float = float("inf")  # loss >= 20


DEFAULT_THRESHOLDS = LabelThresholds()

# Mate mapping for win probability (D4): mate for mover = 100, mate against = 0
MATE_WIN_PROB = 100.0
MATE_LOSS_WIN_PROB = 0.0


def win_probability_from_cp(cp: int, k: float = DEFAULT_K) -> float:
    """Convert centipawns (White's perspective) to win probability for White.

    Formula: wp = 50 + 50 * (2 / (1 + exp(-k * cp)) - 1)
    = 50 + 50 * tanh(k * cp / 2)

    Args:
        cp: Centipawns from White's perspective.
        k: Logistic curve steepness (default from D4).

    Returns:
        Win probability for White in [0, 100].
    """
    if cp >= 10000:  # effectively infinite advantage
        return 100.0
    if cp <= -10000:
        return 0.0
    return 50.0 + 50.0 * (2.0 / (1.0 + math.exp(-k * cp)) - 1.0)


def win_probability_from_mate(mate_in: int, side_to_move: Literal["white", "black"]) -> float:
    """Convert mate score to win probability for the side to move.

    Args:
        mate_in: Signed mate distance. Positive = White mates.
        side_to_move: Which side is to move in the current position.

    Returns:
        Win probability for side_to_move in [0, 100].
    """
    if mate_in == 0:
        return 50.0  # should not happen, but safe default

    # Determine if side_to_move is the mating side
    white_mates = mate_in > 0
    if (side_to_move == "white") == white_mates:
        return MATE_WIN_PROB
    return MATE_LOSS_WIN_PROB


def win_probability(
    cp: int | None,
    mate_in: int | None,
    side_to_move: Literal["white", "black"],
    k: float = DEFAULT_K,
) -> float:
    """Win probability for side_to_move from engine score.

    Args:
        cp: Centipawns from White's perspective (None if mate).
        mate_in: Signed mate distance (None if cp available).
        side_to_move: "white" or "black".
        k: Logistic curve constant.

    Returns:
        Win probability for side_to_move in [0, 100].
    """
    if mate_in is not None:
        return win_probability_from_mate(mate_in, side_to_move)
    if cp is None:
        return 50.0  # unknown
    if side_to_move == "white":
        return win_probability_from_cp(cp, k)
    # Black's perspective = 100 - White's
    return 100.0 - win_probability_from_cp(cp, k)


def cp_for_mover(cp: int | None, side_to_move: Literal["white", "black"]) -> int | None:
    """Convert White-perspective cp to mover's perspective."""
    if cp is None:
        return None
    return cp if side_to_move == "white" else -cp


def mate_for_mover(mate_in: int | None, side_to_move: Literal["white", "black"]) -> int | None:
    """Convert White-perspective mate_in to mover's perspective.

    Positive = mover mates, negative = mover gets mated.
    """
    if mate_in is None:
        return None
    return mate_in if side_to_move == "white" else -mate_in


@dataclass(frozen=True)
class ClassificationResult:
    """Result of move classification."""
    label: Literal["best", "good", "inaccuracy", "mistake", "blunder"]
    win_prob_before: float
    win_prob_after: float
    loss: float  # win_prob_before - win_prob_after (mover's perspective)
    missed_mate: bool = False
    allowed_mate: bool = False


def classify_move(
    cp_before: int | None,
    mate_before: int | None,
    cp_after: int | None,
    mate_after: int | None,
    side_to_move: Literal["white", "black"],
    played_move_is_best: bool = False,
    thresholds: LabelThresholds = DEFAULT_THRESHOLDS,
    k: float = DEFAULT_K,
) -> ClassificationResult:
    """Classify a move based on win-probability loss (D4).

    Args:
        cp_before: Centipawns before move from MOVER's perspective.
        mate_before: Mate in N before move from MOVER's perspective (positive = mover mates).
        cp_after: Centipawns after move from MOVER's perspective.
        mate_after: Mate in N after move from MOVER's perspective (positive = mover mates).
        side_to_move: Side that played the move (used only for mate handling).
        played_move_is_best: If True, label is "best" regardless of loss.
        thresholds: Classification thresholds.
        k: Win probability curve constant.

    Returns:
        ClassificationResult with label, win probs, loss, and mate flags.
    """
    # cp is already from mover's perspective, so win prob for mover:
    wp_before = win_probability_from_cp(cp_before or 0, k) if cp_before is not None else 50.0
    wp_after = win_probability_from_cp(cp_after or 0, k) if cp_after is not None else 50.0

    # Handle mate scores (mate is already from mover's perspective)
    if mate_before is not None:
        wp_before = MATE_WIN_PROB if mate_before > 0 else MATE_LOSS_WIN_PROB
    if mate_after is not None:
        wp_after = MATE_WIN_PROB if mate_after > 0 else MATE_LOSS_WIN_PROB

    loss = wp_before - wp_after

    # Mate transition flags (D4)
    missed_mate = False
    allowed_mate = False

    if mate_before is not None and mate_after is not None:
        # Both positions are mates - check if mate distance changed
        mb = mate_for_mover(mate_before, side_to_move)
        ma = mate_for_mover(mate_after, side_to_move)
        if mb is not None and ma is not None:
            if mb > 0 and ma <= 0:
                # Had forced mate, lost it
                missed_mate = True
            elif mb <= 0 and ma > 0:
                # Was getting mated, now has forced mate
                allowed_mate = True

    if played_move_is_best or loss < thresholds.best:
        label = "best"
    elif loss < thresholds.good:
        label = "good"
    elif loss < thresholds.inaccuracy:
        label = "inaccuracy"
    elif loss < thresholds.mistake:
        label = "mistake"
    else:
        label = "blunder"

    return ClassificationResult(
        label=label,
        win_prob_before=wp_before,
        win_prob_after=wp_after,
        loss=loss,
        missed_mate=missed_mate,
        allowed_mate=allowed_mate,
    )


def classify_move_for_mover(
    eval_before_cp: int | None,
    eval_before_mate: int | None,
    eval_after_cp: int | None,
    eval_after_mate: int | None,
    side_to_move: Literal["white", "black"],
    played_move_is_best: bool = False,
    thresholds: LabelThresholds = DEFAULT_THRESHOLDS,
    k: float = DEFAULT_K,
) -> ClassificationResult:
    """Classify a move from the mover's perspective.

    This is the main entry point. It takes White-perspective evals
    and converts to mover's perspective before classification.

    Args:
        eval_before_cp: White-perspective cp before move.
        eval_before_mate: White-perspective mate before move.
        eval_after_cp: White-perspective cp after move.
        eval_after_mate: White-perspective mate after move.
        side_to_move: Side that played the move.
        played_move_is_best: Whether played move equals engine best.
        thresholds: Classification thresholds.
        k: Win probability curve constant.

    Returns:
        ClassificationResult.
    """
    # Convert to mover's perspective for classification
    cp_before = cp_for_mover(eval_before_cp, side_to_move)
    mate_before = mate_for_mover(eval_before_mate, side_to_move)
    cp_after = cp_for_mover(eval_after_cp, side_to_move)
    mate_after = mate_for_mover(eval_after_mate, side_to_move)

    return classify_move(
        cp_before=cp_before,
        mate_before=mate_before,
        cp_after=cp_after,
        mate_after=mate_after,
        side_to_move=side_to_move,
        played_move_is_best=played_move_is_best,
        thresholds=thresholds,
        k=k,
    )


def accuracy_score(classifications: list[ClassificationResult]) -> float:
    """Average centipawn loss converted to 0-100 accuracy (D4).

    Not yet implemented - placeholder for P9.5 per-player accuracy.
    """
    if not classifications:
        return 100.0
    # TODO: implement per D4 accuracy formula
    return 100.0


@dataclass(frozen=True)
class CriticalMoment:
    """A critical moment in the game."""
    ply: int
    reason: Literal["large_swing", "missed_mate", "only_move"]
    loss: float
    eval_before_cp: int | None
    eval_after_cp: int | None


def detect_critical_moments(
    analyses: list[dict],
    thresholds: LabelThresholds = DEFAULT_THRESHOLDS,
    k: float = DEFAULT_K,
) -> list[CriticalMoment]:
    """Detect critical moments per D5.

    Args:
        analyses: List of per-ply analysis dicts with keys:
            - ply
            - side_to_move
            - eval_before_cp, eval_before_mate
            - eval_after_cp, eval_after_mate
            - best_move (UCI)
            - played_move (UCI)
            - pv (list of UCI) - optional, for only-move check
        thresholds: Classification thresholds.
        k: Win probability curve constant.

    Returns:
        List of CriticalMoment, deduplicated for adjacent plies.
    """
    moments: list[CriticalMoment] = []

    for i, a in enumerate(analyses):
        side = a["side_to_move"]
        cp_before = a.get("eval_before_cp")
        mate_before = a.get("eval_before_mate")
        cp_after = a.get("eval_after_cp")
        mate_after = a.get("eval_after_mate")
        played = a.get("played_move")
        best = a.get("best_move")
        pv = a.get("pv", [])

        # Classify
        result = classify_move_for_mover(
            eval_before_cp=cp_before,
            eval_before_mate=mate_before,
            eval_after_cp=cp_after,
            eval_after_mate=mate_after,
            side_to_move=side,
            played_move_is_best=(played == best),
            thresholds=thresholds,
            k=k,
        )

        # D5 criteria:
        # 1. label is mistake or blunder with loss >= 15
        # 2. missed_mate
        # 3. only move: MultiPV=2, second-best at least 20 points worse,
        #    and played move is not best
        is_critical = False
        reason: Literal["large_swing", "missed_mate", "only_move"] = "large_swing"

        if result.missed_mate:
            is_critical = True
            reason = "missed_mate"
        elif result.label in ("mistake", "blunder") and result.loss >= 15:
            is_critical = True
            reason = "large_swing"
        elif pv and len(pv) >= 2 and played != best:
            # Only-move check: need MultiPV=2 to have second line
            # For now, assume pv[0] is best, pv[1] is second-best
            # Would need eval of second line to check 20-point gap
            pass  # Requires MultiPV engine output

        if is_critical:
            # Deduplicate adjacent
            if not moments or moments[-1].ply != a["ply"] - 1:
                moments.append(CriticalMoment(
                    ply=a["ply"],
                    reason=reason,
                    loss=result.loss,
                    eval_before_cp=cp_before,
                    eval_after_cp=cp_after,
                ))

    return moments