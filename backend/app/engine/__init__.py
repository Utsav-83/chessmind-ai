"""ChessMind AI Engine Layer.

Exports:
- UCI wrapper for Stockfish subprocess management
- Pure analysis math functions
"""

from app.engine.uci import (
    EngineConfig,
    EngineError,
    EngineCrashError,
    EngineInfo,
    BestMove,
    AnalysisResult,
    StockfishProcess,
    analyze_position,
)
from app.engine.math import (
    DEFAULT_K,
    DEFAULT_THRESHOLDS,
    LabelThresholds,
    win_probability_from_cp,
    win_probability_from_mate,
    win_probability,
    cp_for_mover,
    mate_for_mover,
    ClassificationResult,
    classify_move,
    classify_move_for_mover,
    accuracy_score,
    CriticalMoment,
    detect_critical_moments,
)

__all__ = [
    # UCI
    "EngineConfig",
    "EngineError",
    "EngineCrashError",
    "EngineInfo",
    "BestMove",
    "AnalysisResult",
    "StockfishProcess",
    "analyze_position",
    # Math
    "DEFAULT_K",
    "DEFAULT_THRESHOLDS",
    "LabelThresholds",
    "win_probability_from_cp",
    "win_probability_from_mate",
    "win_probability",
    "cp_for_mover",
    "mate_for_mover",
    "ClassificationResult",
    "classify_move",
    "classify_move_for_mover",
    "accuracy_score",
    "CriticalMoment",
    "detect_critical_moments",
]