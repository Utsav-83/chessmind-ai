"""UCI parser tests using recorded engine transcripts (no engine needed)."""


from pathlib import Path

import chess
import pytest

from app.engine.uci import (
    EngineConfig,
    EngineError,
    EngineInfo,
    StockfishProcess,
    _white_perspective,
)


class TestEngineInfoParsing:
    """Test parsing of 'info' lines."""

    def test_parse_basic_info(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)  # bypass __init__
        line = "info depth 18 seldepth 24 multipv 1 score cp 45 nodes 123456 pv e2e4 e7e5 g1f3"
        info = proc._parse_info(line)
        assert info is not None
        assert info.depth == 18
        assert info.seldepth == 24
        assert info.multipv == 1
        assert info.score_cp == 45
        assert info.score_mate is None
        assert info.nodes == 123456
        assert info.pv == ("e2e4", "e7e5", "g1f3")

    def test_parse_mate_score(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        line = "info depth 10 score mate 3 nodes 5000 pv e1g1"
        info = proc._parse_info(line)
        assert info is not None
        assert info.score_cp is None
        assert info.score_mate == 3
        assert info.pv == ("e1g1",)

    def test_parse_negative_cp(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        line = "info depth 15 score cp -85 nodes 200000 pv d2d4"
        info = proc._parse_info(line)
        assert info is not None
        assert info.score_cp == -85

    def test_parse_multipv(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        line = "info depth 12 multipv 2 score cp 10 nodes 5000 pv e2e3"
        info = proc._parse_info(line)
        assert info is not None
        assert info.multipv == 2

    def test_parse_empty_pv(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        line = "info depth 5 score cp 0 nodes 100"
        info = proc._parse_info(line)
        assert info is not None
        assert info.pv == ()

    def test_parse_none_for_non_info(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        assert proc._parse_info("bestmove e2e4") is None
        assert proc._parse_info("uciok") is None
        assert proc._parse_info("") is None
        assert proc._parse_info("random line") is None


class TestBestMoveParsing:
    """Test parsing of 'bestmove' lines."""

    def test_parse_bestmove_only(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        line = "bestmove e2e4"
        bm = proc._parse_bestmove(line)
        assert bm.move == "e2e4"
        assert bm.ponder is None

    def test_parse_bestmove_with_ponder(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        line = "bestmove e2e4 ponder e7e5"
        bm = proc._parse_bestmove(line)
        assert bm.move == "e2e4"
        assert bm.ponder == "e7e5"

    def test_FR_04_parse_stockfish_no_legal_move(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        bm = proc._parse_bestmove("bestmove (none)")
        assert bm.move == ""
        assert bm.ponder is None

    def test_parse_long_moves(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        line = "bestmove e7e8q"
        bm = proc._parse_bestmove(line)
        assert bm.move == "e7e8q"

    def test_parse_invalid_returns_empty(self) -> None:
        proc = StockfishProcess.__new__(StockfishProcess)
        # Invalid lines should not crash
        bm = proc._parse_bestmove("bestmove")
        assert bm.move == ""
        bm = proc._parse_bestmove("not a bestmove line")
        assert bm.move == ""


def test_FR_04_engine_scores_are_stored_from_white_perspective() -> None:
    cp_info = _white_perspective(EngineInfo(score_cp=45), chess.BLACK)
    mate_info = _white_perspective(EngineInfo(score_mate=3), chess.BLACK)

    assert cp_info.score_cp == -45
    assert mate_info.score_mate == -3


def test_FR_04_relative_stockfish_path_is_anchored_to_repository_root(monkeypatch) -> None:
    monkeypatch.setenv("STOCKFISH_PATH", "tools/windows/stockfish.exe")
    config = EngineConfig.from_env()
    repository_root = Path(__file__).resolve().parents[3]
    assert config.path == str(repository_root / "tools/windows/stockfish.exe")


def test_FR_04_missing_stockfish_path_is_rejected(monkeypatch) -> None:
    monkeypatch.delenv("STOCKFISH_PATH", raising=False)

    with pytest.raises(EngineError):
        EngineConfig.from_env().validate()


def test_FR_04_empty_stockfish_path_is_rejected(monkeypatch) -> None:
    monkeypatch.setenv("STOCKFISH_PATH", "")

    with pytest.raises(EngineError):
        EngineConfig.from_env().validate()


def test_FR_04_stockfish_directory_path_is_rejected(tmp_path: Path) -> None:
    with pytest.raises(EngineError):
        EngineConfig(path=str(tmp_path)).validate()


def test_FR_04_nonexistent_stockfish_file_is_rejected(tmp_path: Path) -> None:
    with pytest.raises(EngineError):
        EngineConfig(path=str(tmp_path / "missing-stockfish.exe")).validate()
