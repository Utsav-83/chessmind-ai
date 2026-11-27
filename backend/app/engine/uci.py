"""Async UCI wrapper around Stockfish.

Handles process lifecycle, command serialization, and output parsing.
All scores normalized to White's perspective per AGENTS.md rule 4.
"""

import asyncio
import os
from collections.abc import Callable
from dataclasses import dataclass, replace
from pathlib import Path

import chess


@dataclass(frozen=True)
class EngineConfig:
    """Stockfish configuration from environment."""
    path: str
    threads: int = 1
    hash_mb: int = 64
    multipv: int = 1
    depth: int | None = None
    nodes: int | None = None
    movetime_ms: int | None = None

    def __post_init__(self) -> None:
        raw_path = self.path.strip()
        if not raw_path:
            object.__setattr__(self, "path", "")
            return

        path = Path(raw_path).expanduser()
        if not path.is_absolute():
            repository_root = Path(__file__).resolve().parents[3]
            path = repository_root / path
        object.__setattr__(self, "path", str(path.resolve()))

    @classmethod
    def from_env(cls) -> "EngineConfig":
        path = os.environ.get("STOCKFISH_PATH", "")
        threads = int(os.environ.get("STOCKFISH_THREADS", "1"))
        hash_mb = int(os.environ.get("STOCKFISH_HASH", "64"))
        multipv = int(os.environ.get("STOCKFISH_MULTIPV", "1"))
        depth = int(os.environ.get("STOCKFISH_DEPTH", "16"))
        nodes = int(os.environ["STOCKFISH_NODES"]) if "STOCKFISH_NODES" in os.environ else None
        movetime_ms = (
            int(os.environ["STOCKFISH_MOVETIME_MS"])
            if "STOCKFISH_MOVETIME_MS" in os.environ
            else None
        )
        return cls(
            path=path,
            threads=threads,
            hash_mb=hash_mb,
            multipv=multipv,
            depth=depth,
            nodes=nodes,
            movetime_ms=movetime_ms,
        )

    def validate(self) -> None:
        if not self.path.strip():
            raise EngineError("STOCKFISH_PATH must be set to a Stockfish binary")
        if not Path(self.path).is_file():
            raise EngineError(f"Stockfish binary not found at {self.path}")
        if not os.access(self.path, os.X_OK):
            raise EngineError(f"Stockfish binary at {self.path} is not executable")
        if self.depth is None and self.nodes is None and self.movetime_ms is None:
            raise EngineError(
                "At least one of STOCKFISH_DEPTH, STOCKFISH_NODES, or "
                "STOCKFISH_MOVETIME_MS must be set"
            )


class EngineError(Exception):
    """Raised for engine-related failures."""
    pass


class EngineCrashError(EngineError):
    """Raised when the engine process dies unexpectedly."""
    pass


@dataclass(frozen=True)
class EngineInfo:
    """Parsed 'info' line from Stockfish."""
    depth: int | None = None
    seldepth: int | None = None
    multipv: int | None = None
    score_cp: int | None = None  # centipawns from White's perspective
    score_mate: int | None = None  # mate in N, positive = White mates
    nodes: int | None = None
    pv: tuple[str, ...] = ()


@dataclass(frozen=True)
class BestMove:
    """Parsed 'bestmove' line from Stockfish."""
    move: str  # UCI
    ponder: str | None = None  # UCI


@dataclass(frozen=True)
class AnalysisResult:
    """Complete analysis result for a position."""
    info: EngineInfo
    bestmove: BestMove
    engine_id_name: str
    variations: tuple[EngineInfo, ...] = ()


def _white_perspective(info: EngineInfo, side_to_move: chess.Color) -> EngineInfo:
    if side_to_move == chess.WHITE:
        return info
    return replace(
        info,
        score_cp=-info.score_cp if info.score_cp is not None else None,
        score_mate=-info.score_mate if info.score_mate is not None else None,
    )


class StockfishProcess:
    """Async subprocess wrapper for a single Stockfish instance.

    Commands are sent sequentially. Each command type has a dedicated
    response reader that knows when the response is complete.
    """

    def __init__(self, config: EngineConfig) -> None:
        self.config = config
        self._process: asyncio.subprocess.Process | None = None
        self._stdin: asyncio.StreamWriter | None = None
        self._stdout: asyncio.StreamReader | None = None
        self._reader_task: asyncio.Task | None = None
        self._engine_id_name: str = ""
        self._started = False
        self._lines: asyncio.Queue[str] = asyncio.Queue()
        self._closed = False

    async def start(self) -> None:
        """Start the Stockfish process and complete handshake."""
        if self._started:
            return

        self._process = await asyncio.create_subprocess_exec(
            self.config.path,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        self._stdin = self._process.stdin
        self._stdout = self._process.stdout

        # Start background line reader
        self._reader_task = asyncio.create_task(self._line_reader())

        await self._handshake()
        await self._configure()
        self._started = True

    async def _line_reader(self) -> None:
        """Background task: read lines from stdout and push to queue."""
        assert self._stdout is not None
        try:
            async for line_bytes in self._stdout:
                line = line_bytes.decode().strip()
                if line:
                    await self._lines.put(line)
        except Exception:
            pass
        finally:
            self._closed = True

    async def _read_line(self) -> str | None:
        """Read next line from the queue, or None if closed."""
        if self._closed and self._lines.empty():
            return None
        try:
            return await asyncio.wait_for(self._lines.get(), timeout=30.0)
        except TimeoutError:
            return None

    async def _handshake(self) -> None:
        """Send 'uci' and wait for 'uciok', capturing engine id name."""
        assert self._stdin is not None
        self._stdin.write(b"uci\n")
        await self._stdin.drain()

        while True:
            line = await self._read_line()
            if line is None:
                raise EngineError("Engine closed during handshake")
            if line == "uciok":
                break
            if line.startswith("id name "):
                self._engine_id_name = line[8:].strip()

    async def _configure(self) -> None:
        """Apply configuration options."""
        assert self._stdin is not None
        self._stdin.write(f"setoption name Threads value {self.config.threads}\n".encode())
        self._stdin.write(f"setoption name Hash value {self.config.hash_mb}\n".encode())
        if self.config.multipv > 1:
            self._stdin.write(f"setoption name MultiPV value {self.config.multipv}\n".encode())
        await self._stdin.drain()

        # Wait for "readyok" after isready
        self._stdin.write(b"isready\n")
        await self._stdin.drain()
        while True:
            line = await self._read_line()
            if line is None:
                raise EngineError("Engine closed during configure")
            if line == "readyok":
                break

    async def _send_command(self, cmd: str) -> None:
        """Send a command without waiting for response."""
        assert self._stdin is not None
        self._stdin.write(f"{cmd}\n".encode())
        await self._stdin.drain()

    async def _read_until(self, stop_predicate: Callable[[str], bool]) -> list[str]:
        """Read lines until stop_predicate(line) is True.

        Returns all lines read (including the one that matched).
        """
        lines = []
        while True:
            line = await self._read_line()
            if line is None:
                raise EngineError("Engine closed unexpectedly")
            lines.append(line)
            if stop_predicate(line):
                break
        return lines

    async def analyze(
        self,
        board: chess.Board,
        depth: int | None = None,
        nodes: int | None = None,
        movetime_ms: int | None = None,
    ) -> AnalysisResult:
        """Analyze a position and return parsed result.

        Args:
            board: python-chess Board with the position to analyze.
            depth: Override depth limit for this analysis.
            nodes: Override node limit for this analysis.
            movetime_ms: Override time limit for this analysis.

        Returns:
            AnalysisResult with parsed info and bestmove.
        """
        if not self._started:
            await self.start()

        # Build go command
        go_parts = ["go"]
        if depth is not None:
            go_parts.append(f"depth {depth}")
        elif nodes is not None:
            go_parts.append(f"nodes {nodes}")
        elif movetime_ms is not None:
            go_parts.append(f"movetime {movetime_ms}")
        elif self.config.depth is not None:
            go_parts.append(f"depth {self.config.depth}")
        elif self.config.nodes is not None:
            go_parts.append(f"nodes {self.config.nodes}")
        elif self.config.movetime_ms is not None:
            go_parts.append(f"movetime {self.config.movetime_ms}")
        else:
            raise EngineError("No analysis limit specified")

        go_cmd = " ".join(go_parts)

        # Send position + go
        # The complete FEN already describes the current position. Replaying
        # board.move_stack after that FEN would apply the game twice.
        pos_cmd = f"position fen {board.fen()}"

        await self._send_command(pos_cmd)
        await self._send_command(go_cmd)

        # Parse output: read lines until bestmove
        info_lines: list[EngineInfo] = []
        bestmove: BestMove | None = None

        while True:
            line = await self._read_line()
            if line is None:
                raise EngineError("Engine closed during analysis")
            if line.startswith("info "):
                info = self._parse_info(line)
                if info is not None:
                    info_lines.append(_white_perspective(info, board.turn))
            elif line.startswith("bestmove "):
                bestmove = self._parse_bestmove(line)
                break

        if bestmove is None:
            raise EngineError("Engine did not return bestmove")

        # MultiPV emits several info lines at the final depth. Keep the newest
        # line for each rank and return rank one as the primary result.
        variations: tuple[EngineInfo, ...] = ()
        if info_lines:
            deepest = max(info.depth or 0 for info in info_lines)
            by_rank: dict[int, EngineInfo] = {}
            for info in info_lines:
                if (info.depth or 0) == deepest:
                    by_rank[info.multipv or 1] = info
            variations = tuple(by_rank[rank] for rank in sorted(by_rank))
        final_info = next(
            (info for info in variations if info.multipv in (None, 1)),
            info_lines[-1] if info_lines else EngineInfo(),
        )

        return AnalysisResult(
            info=final_info,
            bestmove=bestmove,
            engine_id_name=self._engine_id_name,
            variations=variations,
        )

    def _parse_info(self, line: str) -> EngineInfo | None:
        """Parse an 'info' line from Stockfish."""
        if not line.startswith("info "):
            return None
        parts = line.split()
        if len(parts) < 2:
            return None

        info = EngineInfo()
        i = 1
        while i < len(parts):
            token = parts[i]
            if token == "depth" and i + 1 < len(parts):
                info = EngineInfo(
                    depth=int(parts[i + 1]),
                    **{k: v for k, v in info.__dict__.items() if k != "depth"},
                )
                i += 2
            elif token == "seldepth" and i + 1 < len(parts):
                info = EngineInfo(
                    seldepth=int(parts[i + 1]),
                    **{k: v for k, v in info.__dict__.items() if k != "seldepth"},
                )
                i += 2
            elif token == "multipv" and i + 1 < len(parts):
                info = EngineInfo(
                    multipv=int(parts[i + 1]),
                    **{k: v for k, v in info.__dict__.items() if k != "multipv"},
                )
                i += 2
            elif token == "score" and i + 1 < len(parts):
                score_type = parts[i + 1]
                if score_type == "cp" and i + 2 < len(parts):
                    info = EngineInfo(
                        score_cp=int(parts[i + 2]),
                        **{k: v for k, v in info.__dict__.items() if k != "score_cp"},
                    )
                    i += 3
                elif score_type == "mate" and i + 2 < len(parts):
                    info = EngineInfo(
                        score_mate=int(parts[i + 2]),
                        **{k: v for k, v in info.__dict__.items() if k != "score_mate"},
                    )
                    i += 3
                else:
                    i += 2
            elif token == "nodes" and i + 1 < len(parts):
                info = EngineInfo(
                    nodes=int(parts[i + 1]),
                    **{k: v for k, v in info.__dict__.items() if k != "nodes"},
                )
                i += 2
            elif token == "pv":
                pv_moves = parts[i + 1:]
                info = EngineInfo(
                    pv=tuple(pv_moves),
                    **{k: v for k, v in info.__dict__.items() if k != "pv"},
                )
                break
            else:
                i += 1
        return info

    def _parse_bestmove(self, line: str) -> BestMove:
        """Parse a 'bestmove' line from Stockfish."""
        if not line.startswith("bestmove "):
            return BestMove(move="", ponder=None)
        parts = line.split()
        move = parts[1] if len(parts) > 1 else ""
        if move == "(none)":
            move = ""
        ponder = parts[3] if len(parts) > 3 and parts[2] == "ponder" else None
        return BestMove(move=move, ponder=ponder)

    async def shutdown(self) -> None:
        """Clean shutdown of the Stockfish process."""
        if self._process is None:
            return
        try:
            if self._stdin and not self._stdin.is_closing():
                self._stdin.write(b"quit\n")
                await self._stdin.drain()
            await asyncio.wait_for(self._process.wait(), timeout=5.0)
        except (TimeoutError, ProcessLookupError):
            if self._process and self._process.returncode is None:
                self._process.kill()
                await self._process.wait()
        finally:
            self._process = None
            self._stdin = None
            self._stdout = None
            if self._reader_task:
                self._reader_task.cancel()
                try:
                    await self._reader_task
                except asyncio.CancelledError:
                    pass
            self._started = False


async def analyze_position(
    board: chess.Board,
    config: EngineConfig | None = None,
    depth: int | None = None,
    nodes: int | None = None,
    movetime_ms: int | None = None,
) -> AnalysisResult:
    """Convenience function for one-shot analysis.

    Creates a process, analyzes, and shuts down.
    """
    config = config or EngineConfig.from_env()
    config.validate()
    if board.is_game_over():
        outcome = board.outcome()
        score_cp = 0
        if outcome is not None and outcome.winner is not None:
            score_cp = 10_000 if outcome.winner == chess.WHITE else -10_000
        return AnalysisResult(
            info=EngineInfo(score_cp=score_cp, depth=0, nodes=0),
            bestmove=BestMove(move=""),
            engine_id_name="terminal position (Stockfish not invoked)",
        )

    process = StockfishProcess(config)
    try:
        await process.start()
        return await process.analyze(board, depth, nodes, movetime_ms)
    finally:
        await process.shutdown()
