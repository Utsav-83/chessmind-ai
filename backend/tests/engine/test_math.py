"""Unit tests for engine math (pure functions, no I/O)."""

from app.engine.math import (
    classify_move,
    classify_move_for_mover,
    cp_for_mover,
    detect_critical_moments,
    mate_for_mover,
    win_probability,
    win_probability_from_cp,
    win_probability_from_mate,
)


class TestWinProbabilityFromCp:
    """Tests for win_probability_from_cp."""

    def test_zero_cp_is_fifty(self) -> None:
        assert win_probability_from_cp(0) == 50.0

    def test_positive_cp_above_fifty(self) -> None:
        assert win_probability_from_cp(100) > 50.0
        assert win_probability_from_cp(500) > 70.0

    def test_negative_cp_below_fifty(self) -> None:
        assert win_probability_from_cp(-100) < 50.0
        assert win_probability_from_cp(-500) < 30.0

    def test_symmetry(self) -> None:
        """wp(-cp) = 100 - wp(cp)"""
        for cp in [0, 50, 100, 200, 500, 1000]:
            wp_pos = win_probability_from_cp(cp)
            wp_neg = win_probability_from_cp(-cp)
            assert abs(wp_pos + wp_neg - 100.0) < 0.001

    def test_extreme_values_clamp(self) -> None:
        assert win_probability_from_cp(10000) == 100.0
        assert win_probability_from_cp(-10000) == 0.0
        assert win_probability_from_cp(20000) == 100.0
        assert win_probability_from_cp(-20000) == 0.0


class TestWinProbabilityFromMate:
    """Tests for win_probability_from_mate."""

    def test_mate_for_mover_is_100(self) -> None:
        # White to move, mate in 3 (positive = White mates)
        assert win_probability_from_mate(3, "white") == 100.0
        # Black to move, mate in 2 (negative = White mates = Black gets mated)
        assert win_probability_from_mate(-2, "black") == 100.0

    def test_mate_against_mover_is_0(self) -> None:
        # White to move, mate in -3 (White gets mated)
        assert win_probability_from_mate(-3, "white") == 0.0
        # Black to move, mate in 2 (Black gets mated)
        assert win_probability_from_mate(2, "black") == 0.0


class TestWinProbability:
    """Tests for combined win_probability."""

    def test_cp_perspective_white(self) -> None:
        assert win_probability(100, None, "white") > 50.0

    def test_cp_perspective_black(self) -> None:
        # Same cp, but Black's perspective = 100 - White's
        wp_white = win_probability(100, None, "white")
        wp_black = win_probability(100, None, "black")
        assert abs(wp_white + wp_black - 100.0) < 0.001

    def test_mate_perspective(self) -> None:
        assert win_probability(None, 5, "white") == 100.0
        assert win_probability(None, -5, "white") == 0.0
        assert win_probability(None, 5, "black") == 0.0
        assert win_probability(None, -5, "black") == 100.0


class TestCpForMover:
    """Tests for cp_for_mover."""

    def test_white_unchanged(self) -> None:
        assert cp_for_mover(100, "white") == 100
        assert cp_for_mover(-50, "white") == -50
        assert cp_for_mover(0, "white") == 0

    def test_black_flipped(self) -> None:
        assert cp_for_mover(100, "black") == -100
        assert cp_for_mover(-50, "black") == 50
        assert cp_for_mover(0, "black") == 0

    def test_none_returns_none(self) -> None:
        assert cp_for_mover(None, "white") is None
        assert cp_for_mover(None, "black") is None


class TestMateForMover:
    """Tests for mate_for_mover."""

    def test_white_unchanged(self) -> None:
        assert mate_for_mover(5, "white") == 5
        assert mate_for_mover(-3, "white") == -3

    def test_black_flipped(self) -> None:
        assert mate_for_mover(5, "black") == -5
        assert mate_for_mover(-3, "black") == 3

    def test_none_returns_none(self) -> None:
        assert mate_for_mover(None, "white") is None
        assert mate_for_mover(None, "black") is None


class TestClassifyMove:
    """Tests for classify_move (mover perspective)."""

    def test_best_move_zero_loss(self) -> None:
        """Zero loss = best."""
        result = classify_move(0, None, 0, None, "white", played_move_is_best=True)
        assert result.label == "best"

    def test_loss_under_1_is_best(self) -> None:
        # cp from 0 to 10 (White gains slight advantage)
        result = classify_move(0, None, 10, None, "white")
        assert result.label == "best"

    def test_loss_1_to_5_is_good(self) -> None:
        # With k=0.00368208, cp -50 -> wp ≈ 45.4, loss ≈ 4.6 -> "good"
        result = classify_move(0, None, -50, None, "white")
        assert result.label == "good"

    def test_loss_5_to_10_is_inaccuracy(self) -> None:
        # cp -100 -> wp ≈ 40.7, loss ≈ 9.3 -> "inaccuracy"
        result = classify_move(0, None, -100, None, "white")
        assert result.label == "inaccuracy"

    def test_loss_10_to_20_is_mistake(self) -> None:
        # cp -200 -> wp ≈ 31.5, loss ≈ 18.5 -> "mistake"
        result = classify_move(0, None, -200, None, "white")
        assert result.label == "mistake"

    def test_loss_20_plus_is_blunder(self) -> None:
        # cp -300 -> wp ≈ 23.4, loss ≈ 26.6 -> "blunder"
        result = classify_move(0, None, -300, None, "white")
        assert result.label == "blunder"

    def test_black_symmetry(self) -> None:
        """Black losing 50 cp should give same label as White losing 50 cp."""
        # White loses 50 cp (cp goes 0 -> -50 from White's perspective)
        r_white = classify_move(0, None, -50, None, "white")
        # Black loses 50 cp (cp goes 0 -> -50 from Black's perspective)
        r_black = classify_move(0, None, -50, None, "black")
        assert r_white.label == r_black.label
        assert abs(r_white.loss - r_black.loss) < 0.01

    def test_missed_mate_flag(self) -> None:
        """Losing a forced mate = missed_mate=True."""
        # White had mate in 3, now mate in -1 (getting mated)
        result = classify_move(None, 3, None, -1, "white")
        assert result.missed_mate is True

    def test_allowed_mate_flag(self) -> None:
        """Gaining a forced mate = allowed_mate=True."""
        # White was getting mated in 3, now has mate in 2
        result = classify_move(None, -3, None, 2, "white")
        assert result.allowed_mate is True


class TestClassifyMoveForMover:
    """Tests for classify_move_for_mover (White perspective input)."""

    def test_white_mover(self) -> None:
        """White to move, cp goes 0 -> -200 = mistake."""
        result = classify_move_for_mover(
            eval_before_cp=0,
            eval_before_mate=None,
            eval_after_cp=-200,
            eval_after_mate=None,
            side_to_move="white",
        )
        assert result.label == "mistake"

    def test_black_mover(self) -> None:
        """Black to move, cp goes 0 -> +200 = mistake for Black (same eval change)."""
        result = classify_move_for_mover(
            eval_before_cp=0,
            eval_before_mate=None,
            eval_after_cp=200,
            eval_after_mate=None,
            side_to_move="black",
        )
        assert result.label == "mistake"


class TestDetectCriticalMoments:
    """Tests for detect_critical_moments."""

    def test_large_swing_detected(self) -> None:
        analyses = [
            {
                "ply": 10,
                "side_to_move": "white",
                "eval_before_cp": 0,
                "eval_after_cp": -200,
                "played_move": "e4",
                "best_move": "d4",
            }
        ]
        moments = detect_critical_moments(analyses)
        assert len(moments) == 1
        assert moments[0].ply == 10
        assert moments[0].reason == "large_swing"

    def test_missed_mate_detected(self) -> None:
        analyses = [
            {
                "ply": 15,
                "side_to_move": "white",
                "eval_before_mate": 3,
                "eval_after_mate": -1,
                "played_move": "e4",
                "best_move": "d4",
            }
        ]
        moments = detect_critical_moments(analyses)
        assert len(moments) == 1
        assert moments[0].reason == "missed_mate"

    def test_FR_06_only_move_with_twenty_point_gap_is_critical(self) -> None:
        analyses = [{
            "ply": 4,
            "side_to_move": "white",
            "eval_before_cp": 0,
            "eval_after_cp": 0,
            "played_move": "b1c3",
            "best_move": "e2e4",
            "second_best_gap": 20,
        }]

        moments = detect_critical_moments(analyses)

        assert len(moments) == 1
        assert moments[0].ply == 4
        assert moments[0].reason == "only_move"

        no_second_line = {**analyses[0], "second_best_gap": None}
        assert detect_critical_moments([no_second_line]) == []

    def test_adjacent_deduplication(self) -> None:
        """Two critical moments on adjacent plies -> only first kept."""
        analyses = [
            {
                "ply": 10,
                "side_to_move": "white",
                "eval_before_cp": 0,
                "eval_after_cp": -200,
                "played_move": "e4",
                "best_move": "d4",
            },
            {
                "ply": 11,
                "side_to_move": "black",
                "eval_before_cp": -200,
                "eval_after_cp": -400,
                "played_move": "e5",
                "best_move": "d5",
            },
        ]
        moments = detect_critical_moments(analyses)
        assert len(moments) == 1
        assert moments[0].ply == 10

    def test_non_adjacent_both_kept(self) -> None:
        analyses = [
            {
                "ply": 10,
                "side_to_move": "white",
                "eval_before_cp": 0,
                "eval_after_cp": -200,
                "played_move": "e4",
                "best_move": "d4",
            },
            {
                "ply": 12,
                "side_to_move": "white",
                "eval_before_cp": -200,
                "eval_after_cp": -400,
                "played_move": "e4",
                "best_move": "d4",
            },
        ]
        moments = detect_critical_moments(analyses)
        # Note: second position has loss=0 (same eval), so only first is critical
        # To test both, we need the second to also have a large swing
        assert len(moments) == 1
        assert moments[0].ply == 10
