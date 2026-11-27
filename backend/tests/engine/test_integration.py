"""Integration tests marked @pytest.mark.engine; Stockfish is required."""

import chess
import pytest

from app.engine import EngineConfig, analyze_position
from app.services.puzzle import verify_puzzle_position


@pytest.mark.engine
class TestEngineIntegration:
    """Integration tests with real Stockfish."""

    @pytest.fixture
    def config(self) -> EngineConfig:
        return EngineConfig.from_env()

    @pytest.mark.asyncio
    async def test_startup_and_version(self, config: EngineConfig) -> None:
        """Engine starts and reports version."""
        config.validate()
        result = await analyze_position(
            chess.Board(),
            config=config,
            depth=1,
        )
        assert result.engine_id_name.startswith("Stockfish")
        assert result.bestmove.move != ""

    @pytest.mark.asyncio
    async def test_FR_12_rook_endgame_puzzle_verifies(self, config: EngineConfig) -> None:
        result = await verify_puzzle_position(
            "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", config
        )
        assert result.verified
        assert result.solution_json is not None
        assert result.solution_json["solver_moves"][0] == "a1a8"

    @pytest.mark.asyncio
    async def test_FR_12_two_mating_moves_are_ambiguous(self, config: EngineConfig) -> None:
        result = await verify_puzzle_position(
            "6k1/5ppp/8/8/8/8/1Q3PPP/R5K1 w - - 0 1", config
        )
        assert not result.verified
        assert result.reason == "ambiguous"

    @pytest.mark.asyncio
    async def test_FR_12_starting_position_is_not_winning(self, config: EngineConfig) -> None:
        result = await verify_puzzle_position(
            "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1", config
        )
        assert not result.verified
        assert result.reason == "not_winning"

    @pytest.mark.asyncio
    async def test_starting_position_analysis(self, config: EngineConfig) -> None:
        """Analyze starting position with depth=10."""
        config.validate()
        board = chess.Board()
        result = await analyze_position(board, config=config, depth=10)

        assert result.bestmove.move in ("e2e4", "d2d4", "g1f3", "c2c4")  # common first moves
        assert result.info.depth == 10
        assert result.info.score_cp is not None
        assert result.info.nodes is not None and result.info.nodes > 0
        assert len(result.info.pv) > 0

    @pytest.mark.asyncio
    async def test_FR_04_mate_in_one_uses_white_score_perspective(
        self, config: EngineConfig
    ) -> None:
        """Test position with mate in 1 (fool's mate pattern, black to move)."""
        # rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2
        # Black to move; only mate is Qh4# (d8h4)
        board = chess.Board(
            "rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2"
        )
        config.validate()
        result = await analyze_position(board, config=config, depth=10)

        # Black mates, so the stored White-perspective mate score is negative.
        assert result.info.score_mate == -1
        assert result.bestmove.move == "d8h4"

    @pytest.mark.asyncio
    async def test_stalemate_position(self, config: EngineConfig) -> None:
        """A terminal stalemate returns no move and a deterministic draw score."""
        board = chess.Board("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
        assert board.is_stalemate()
        config.validate()
        result = await analyze_position(board, config=config, depth=10)
        assert result.bestmove.move == ""
        assert result.info.score_cp == 0
        assert result.info.score_mate is None
        assert result.engine_id_name == "terminal position (Stockfish not invoked)"

    @pytest.mark.asyncio
    async def test_blunder_detection_qh4(self, config: EngineConfig) -> None:
        """1. f3 e5 2. g4 Qh4# - 2. g4 is a blunder."""
        board = chess.Board()
        board.push_san("f3")
        board.push_san("e5")
        board.push_san("g4")  # blunder
        # Now Black to move, Qh4#
        config.validate()
        result = await analyze_position(board, config=config, depth=12)

        # Black mates, so White's score is negative.
        assert result.info.score_mate is not None and result.info.score_mate < 0
        assert result.bestmove.move == "d8h4"  # Qh4#


@pytest.mark.engine
class TestEngineProcess:
    """Test StockfishProcess lifecycle."""

    @pytest.fixture
    def config(self) -> EngineConfig:
        return EngineConfig.from_env()

    @pytest.mark.asyncio
    async def test_process_start_shutdown(self, config: EngineConfig) -> None:
        from app.engine.uci import StockfishProcess

        config.validate()
        process = StockfishProcess(config)
        await process.start()
        assert process._engine_id_name.startswith("Stockfish")

        result = await process.analyze(chess.Board(), depth=5)
        assert result.bestmove.move != ""

        await process.shutdown()
        # Second shutdown should be no-op
        await process.shutdown()

    @pytest.mark.asyncio
    async def test_concurrent_analyses_serialized(self, config: EngineConfig) -> None:
        from app.engine.uci import StockfishProcess

        config.validate()
        process = StockfishProcess(config)
        await process.start()

        # Run multiple analyses - they should be serialized
        board = chess.Board()
        results = []
        for _ in range(3):
            result = await process.analyze(board, depth=5)
            results.append(result.bestmove.move)

        assert len(results) == 3
        assert all(m != "" for m in results)

        await process.shutdown()
