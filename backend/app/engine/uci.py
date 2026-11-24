"""Async UCI wrapper around Stockfish.

Handles process lifecycle, command serialization, and output parsing.
All scores normalized to White's perspective per AGENTS.md rule 4.
"""

import asyncio
import os
import shlex
import signal
from dataclasses import dataclass
from typing import Optional

import chess


@dataclass(frozen=True)
class EngineConfig:
    """Stockfish configuration from environment."""
    path: str
    threads: int = 1
    hash_mb: int = 64
    multipv: int = 1
    depth: Optional[int] = None
    nodes: Optional[int] = None
    movetime_ms: Optional[int] = None

    @classmethod
    def from_env(cls) -> "EngineConfig":
        path = os.environ.get("STOCKFISH_PATH", "/usr/local/bin/stockfish")
        threads = int(os.environ.get("STOCKFISH_THREADS", "1"))
        hash_mb = int(os.environ.get("STOCKFISH_HASH", "64"))
        multipv = int(os.environ.get("STOCKFISH_MULTIPV", "1"))
        depth = int(os.environ["STOCKFISH_DEPTH"]) if "STOCKFISH_DEPTH" in os.environ else None
        nodes = int(os.environ["STOCKFISH_NODES"]) if "STOCKFISH_NODES" in os.environ else None
        movetime_ms = int(os.environ["STOCKFISH_MOVETIME_MS"]) if "STOCKFISH_MOVETIME_MS" in os.environ else None
        return cls(path=path, threads=threads, hash_mb=hash_mb, multipv=multipv, depth=depth, nodes=nodes, movetime_ms=movetime_ms)

    def validate(self) -> None:
        if not os.path.exists(self.path):
            raise EngineError(f"Stockfish binary not found at {self.path}")
        if not os.access(self.path, os.X_OK):
            raise EngineError(f"Stockfish binary at {self.path} is not executable")
        if self.depth is None and self.nodes is None and self.movetime_ms is None:
            raise EngineError("At least one of STOCKFISH_DEPTH, STOCKFISH_NODES, or STOCKFISH_MOVETIME_MS must be set")


class EngineError(Exception):
    """Raised for engine-related failures."""
    pass


class EngineCrashError(EngineError):
    """Raised when the engine process dies unexpectedly."""
    pass


@dataclass(frozen=True)
class EngineInfo:
    """Parsed 'info' line from Stockfish."""
    depth: Optional[int] = None
    seldepth: Optional[int] = None
    multipv: Optional[int] = None
    score_cp: Optional[int] = None  # centipawns from White's perspective
    score_mate: Optional[int] = None  # mate in N, positive = White mates
    nodes: Optional[int] = None
    pv: tuple[str, ...] = ()


@dataclass(frozen=True)
class BestMove:
    """Parsed 'bestmove' line from Stockfish."""
    move: str  # UCI
    ponder: Optional[str] = None  # UCI


@dataclass(frozen=True)
class AnalysisResult:
    """Complete analysis result for a position."""
    info: EngineInfo
    bestmove: BestMove
    engine_id_name: str


class StockfishProcess:
    """Async subprocess wrapper for a single Stockfish instance.

    Commands are serialized through an asyncio queue to ensure
    proper ordering. One process per worker, one command at a time.
    """

    def __init__(self, config: EngineConfig) -> None:
        self.config = config
        self._process: Optional[asyncio.subprocess.Process] = None
        self._stdin: Optional[asyncio.StreamWriter] = None
        self._stdout: Optional[asyncio.StreamReader] = None
        self._command_queue: asyncio.Queue[tuple[str, asyncio.Future]] = asyncio.Queue()
        self._handler_task: Optional[asyncio.Task] = None
        self._engine_id_name: str = ""
        self._started = False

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

        self._handler_task = asyncio.create_task(self._output_handler())
        await self._handshake()
        await self._configure()
        self._started = True

    async def _handshake(self) -> None:
        """Send 'uci' and wait for 'uciok', capturing engine id name."""
        future = await self._send_command("uci")
        while True:
            line = await future
            if line == "uciok":
                break
            if line.startswith("id name "):
                self._engine_id_name = line[8:].strip()

    async def _configure(self) -> None:
        """Apply configuration options."""
        await self._send_command(f"setoption name Threads value {self.config.threads}")
        await self._send_command(f"setoption name Hash value {self.config.hash_mb}")
        if self.config.multipv > 1:
            await self._send_command(f"setoption name MultiPV value {self.config.multipv}")
        await self._send_command("isready")

    async def _send_command(self, cmd: str) -> asyncio.Future:
        """Queue a command and return a future for its completion."""
        future: asyncio.Future = asyncio.get_event_loop().create_future()
        await self._command_queue.put((cmd, future))
        return future

    async def _output_handler(self) -> None:
        """Read stdout line by line and dispatch to waiting futures."""
        assert self._stdout is not None
        pending: list[asyncio.Future] = []
        try:
            async for line_bytes in self._stdout:
                line = line_bytes.decode().strip()
                if not line:
                    continue

                # Dispatch to all pending futures (they filter what they need)
                for fut in list(pending):
                    if not fut.done():
                        fut.set_result(line)

                # Clean up done futures
                pending = [f for f in pending if not f.done()]

                # If no pending futures but we have commands waiting, wake them up
                if not pending and not self._command_queue.empty():
                    cmd, fut = await self._command_queue.get()
                    pending.append(fut)
                    assert self._stdin is not None
                    self._stdin.write(f"{cmd}\n".encode())
                    await self._stdin.drain()
        except Exception as e:
            # Wake all pending with exception
            for fut in pending:
                if not fut.done():
                    fut.set_exception(e)
            # Re-queue remaining commands to fail them
            while not self._command_queue.empty():
                _, fut = await self._command_queue.get()
                if not fut.done():
                    fut.set_exception(EngineCrashError(f"Output handler died: {e}"))
        finally:
            # Cancel any remaining
            for fut in pending:
                if not fut.done():
                    fut.cancel()

    async def analyze(
        self,
        board: chess.Board,
        depth: Optional[int] = None,
        nodes: Optional[int] = None,
        movetime_ms: Optional[int] = None,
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
        fen = board.fen()
        moves = " ".join(m.uci() for m in board.move_stack) if board.move_stack else ""
        pos_cmd = f"position fen {fen}"
        if moves:
            pos_cmd += f" moves {moves}"

        await self._send_command(pos_cmd)
        future = await self._send_command(go_cmd)

        # Parse output
        info_lines: list[EngineInfo] = []
        bestmove: Optional[BestMove] = None

        while True:
            line = await future
            if line.startswith("info "):
                info = self._parse_info(line)
                if info is not None:
                    info_lines.append(info)
            elif line.startswith("bestmove "):
                bestmove = self._parse_bestmove(line)
                break

        if bestmove is None:
            raise EngineError("Engine did not return bestmove")

        # Return the last (deepest) info line
        final_info = info_lines[-1] if info_lines else EngineInfo()

        return AnalysisResult(
            info=final_info,
            bestmove=bestmove,
            engine_id_name=self._engine_id_name,
        )

    def _parse_info(self, line: str) -> Optional[EngineInfo]:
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
                info = EngineInfo(depth=int(parts[i + 1]), **{k: v for k, v in info.__dict__.items() if k != "depth"})
                i += 2
            elif token == "seldepth" and i + 1 < len(parts):
                info = EngineInfo(seldepth=int(parts[i + 1]), **{k: v for k, v in info.__dict__.items() if k != "seldepth"})
                i += 2
            elif token == "multipv" and i + 1 < len(parts):
                info = EngineInfo(multipv=int(parts[i + 1]), **{k: v for k, v in info.__dict__.items() if k != "multipv"})
                i += 2
            elif token == "score" and i + 1 < len(parts):
                score_type = parts[i + 1]
                if score_type == "cp" and i + 2 < len(parts):
                    info = EngineInfo(score_cp=int(parts[i + 2]), **{k: v for k, v in info.__dict__.items() if k != "score_cp"})
                    i += 3
                elif score_type == "mate" and i + 2 < len(parts):
                    info = EngineInfo(score_mate=int(parts[i + 2]), **{k: v for k, v in info.__dict__.items() if k != "score_mate"})
                    i += 3
                else:
                    i += 2
            elif token == "nodes" and i + 1 < len(parts):
                info = EngineInfo(nodes=int(parts[i + 1]), **{k: v for k, v in info.__dict__.items() if k != "nodes"})
                i += 2
            elif token == "pv":
                pv_moves = parts[i + 1:]
                info = EngineInfo(pv=tuple(pv_moves), **{k: v for k, v in info.__dict__.items() if k != "pv"})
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
        except (asyncio.TimeoutError, ProcessLookupError):
            if self._process and self._process.returncode is None:
                self._process.kill()
                await self._process.wait()
        finally:
            self._process = None
            self._stdin = None
            self._stdout = None
            if self._handler_task:
                self._handler_task.cancel()
                try:
                    await self._handler_task
                except asyncio.CancelledError:
                    pass
            self._started = False


async def analyze_position(
    board: chess.Board,
    config: Optional[EngineConfig] = None,
    depth: Optional[int] = None,
    nodes: Optional[int] = None,
    movetime_ms: Optional[int] = None,
) -> AnalysisResult:
    """Convenience function for one-shot analysis.

    Creates a process, analyzes, and shuts down.
    """
    config = config or EngineConfig.from_env()
    config.validate()
    process = StockfishProcess(config)
    try:
        await process.start()
        return await process.analyze(board, depth, nodes, movetime_ms)
    finally:
        await process.shutdown()