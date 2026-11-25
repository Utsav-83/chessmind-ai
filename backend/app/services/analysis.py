"""Analysis service: orchestrates game analysis using the engine layer."""

import asyncio
import hashlib
import uuid
from datetime import datetime, timezone
from io import StringIO
from typing import Optional

import chess
import chess.pgn

from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.engine import EngineConfig, analyze_position, EngineError, EngineCrashError
from app.engine.math import (
    classify_move_for_mover,
    detect_critical_moments,
    DEFAULT_THRESHOLDS,
    DEFAULT_K,
    LabelThresholds,
)
from app.models.analysis_job import AnalysisJob, JobStatus, JobType
from app.models.game import Game
from app.models.game_move import GameMove
from app.models.position_analysis import PositionAnalysis, Label
from app.services.job_queue import JobQueue


class AnalysisError(Exception):
    """Raised for analysis errors."""
    pass


class InvalidPGNError(AnalysisError):
    """Raised when PGN is invalid or cannot be parsed."""
    pass


class AnalysisService:
    """Service for analyzing chess games."""

    def __init__(
        self,
        session: AsyncSession,
        job_queue: JobQueue,
        engine_config: Optional[EngineConfig] = None,
        thresholds: Optional[LabelThresholds] = None,
    ) -> None:
        self.session = session
        self.job_queue = job_queue
        self.engine_config = engine_config or EngineConfig.from_env()
        self.thresholds = thresholds or DEFAULT_THRESHOLDS

    async def start_analysis(
        self,
        game_id: uuid.UUID,
        user_id: uuid.UUID,
        *,
        depth: Optional[int] = None,
        multipv: Optional[int] = None,
        plies: Optional[list[int]] = None,
    ) -> AnalysisJob:
        """Start a new analysis job for a game.

        Args:
            game_id: The game to analyze.
            user_id: The user requesting analysis.
            depth: Analysis depth (overrides config).
            multipv: MultiPV setting (overrides config).
            plies: Specific plies to analyze (None = all).

        Returns:
            The created AnalysisJob.
        """
        # Verify game exists and belongs to user
        stmt = select(Game).where(Game.id == game_id, Game.user_id == user_id)
        result = await self.session.execute(stmt)
        game = result.scalar_one_or_none()
        if game is None:
            raise AnalysisError("Game not found or access denied")

        # Build settings snapshot
        blunder_val = self.thresholds.blunder
        if blunder_val == float("inf"):
            blunder_val = 1e9
        settings = {
            "depth": depth or self.engine_config.depth,
            "multipv": multipv or self.engine_config.multipv,
            "plies": plies,
            "thresholds": {
                "best": self.thresholds.best,
                "good": self.thresholds.good,
                "inaccuracy": self.thresholds.inaccuracy,
                "mistake": self.thresholds.mistake,
                "blunder": blunder_val,
            },
            "k": DEFAULT_K,
        }

        # Create job
        job = await self.job_queue.enqueue(
            game_id=game_id,
            user_id=user_id,
            job_type=JobType.ANALYSIS,
            settings=settings,
        )
        await self.session.commit()
        return job

    async def run_analysis_job(self, job_id: uuid.UUID) -> None:
        """Run an analysis job to completion.

        This is called by the worker process.

        Args:
            job_id: The job to run.

        Raises:
            AnalysisError: If the job cannot be run.
            EngineError: If the engine fails.
        """
        job = await self.job_queue.get_job(job_id)
        if job is None:
            raise AnalysisError(f"Job {job_id} not found")

        if job.status != JobStatus.RUNNING:
            raise AnalysisError(f"Job {job_id} is not in RUNNING state")

        game = job.game
        if game is None:
            await self.job_queue.fail_job(job_id, "Game not found")
            await self.session.commit()
            return

        try:
            # Parse PGN and replay moves
            pgn_io = StringIO(game.pgn_text)
            parsed_game = chess.pgn.read_game(pgn_io)
            if parsed_game is None:
                raise InvalidPGNError("Failed to parse PGN")

            # Build board and collect positions to analyze
            board = parsed_game.board()
            positions_to_analyze: list[tuple[int, chess.Board, str, str]] = []  # (ply, board, played_move, side)

            settings = job.settings_json
            target_plies = settings.get("plies")
            depth = settings.get("depth", self.engine_config.depth)
            multipv = settings.get("multipv", self.engine_config.multipv)

            ply = 0
            for move in parsed_game.mainline_moves():
                ply += 1
                side = "white" if board.turn == chess.WHITE else "black"
                played_move = move.uci()

                if target_plies is None or ply in target_plies:
                    # Copy board for analysis
                    analysis_board = board.copy()
                    positions_to_analyze.append((ply, analysis_board, played_move, side))

                board.push(move)

            total_positions = len(positions_to_analyze)
            if total_positions == 0:
                await self.job_queue.complete_job(job_id)
                await self.session.commit()
                return

            # Update job with engine info
            await self.job_queue.update_progress(
                job_id,
                0.0,
                engine_name="Stockfish",  # Will be updated with actual version
                engine_version="unknown",
            )
            await self.session.commit()

            # Analyze each position
            analyses: list[dict] = []
            engine_version = "unknown"

            for i, (ply, analysis_board, played_move, side) in enumerate(positions_to_analyze):
                try:
                    result = await analyze_position(
                        analysis_board,
                        config=self.engine_config,
                        depth=depth,
                    )
                    engine_version = result.engine_id_name

                    # Classify the move
                    eval_before_cp = result.info.score_cp
                    eval_before_mate = result.info.score_mate

                    # We need eval_after - for that we analyze the position AFTER the move
                    # But since we're analyzing the position BEFORE the move, we need to make the move first
                    analysis_board.push_uci(played_move)
                    result_after = await analyze_position(
                        analysis_board,
                        config=self.engine_config,
                        depth=depth,
                    )
                    eval_after_cp = result_after.info.score_cp
                    eval_after_mate = result_after.info.score_mate
                    # Undo for next iteration
                    analysis_board.pop()

                    classification = classify_move_for_mover(
                        eval_before_cp=eval_before_cp,
                        eval_before_mate=eval_before_mate,
                        eval_after_cp=eval_after_cp,
                        eval_after_mate=eval_after_mate,
                        side_to_move=side,
                        played_move_is_best=(played_move == result.bestmove.move),
                        thresholds=self.thresholds,
                        k=DEFAULT_K,
                    )

                    analyses.append({
                        "ply": ply,
                        "side_to_move": side,
                        "fen": analysis_board.fen(),
                        "played_move": played_move,
                        "best_move": result.bestmove.move,
                        "pv": list(result.info.pv),
                        "eval_before_cp": eval_before_cp,
                        "eval_before_mate": eval_before_mate,
                        "eval_after_cp": eval_after_cp,
                        "eval_after_mate": eval_after_mate,
                        "eval_loss": classification.loss,
                        "label": classification.label,
                        "missed_mate": classification.missed_mate,
                        "allowed_mate": classification.allowed_mate,
                        "depth": result.info.depth,
                        "nodes": result.info.nodes,
                    })

                    # Update progress
                    progress = (i + 1) / total_positions
                    await self.job_queue.update_progress(
                        job_id,
                        progress,
                        engine_name=result.engine_id_name,
                        engine_version=engine_version,
                    )
                    await self.session.commit()

                except (EngineError, EngineCrashError) as e:
                    await self.job_queue.fail_job(job_id, f"Engine error at ply {ply}: {e}")
                    await self.session.commit()
                    return

            # Detect critical moments
            critical_moments = detect_critical_moments(analyses, self.thresholds, DEFAULT_K)
            critical_ply_set = {cm.ply for cm in critical_moments}

            # Store results in database - replace existing position_analyses in one transaction
            await self._store_analysis_results(game.id, analyses, critical_ply_set)

            # Update game with engine info if not set
            if not game.pgn_text:
                pass  # pgn_text is never touched per requirements

            # Complete job
            await self.job_queue.complete_job(
                job_id,
                engine_name="Stockfish",
                engine_version=engine_version,
            )
            await self.session.commit()

        except InvalidPGNError:
            await self.job_queue.fail_job(job_id, "Invalid PGN", retryable=False)
            await self.session.commit()
        except (EngineError, EngineCrashError) as e:
            await self.job_queue.fail_job(job_id, f"Engine error: {e}", retryable=True)
            await self.session.commit()
        except Exception as e:
            await self.job_queue.fail_job(job_id, f"Unexpected error: {e}", retryable=True)
            await self.session.commit()

    async def _store_analysis_results(
        self,
        game_id: uuid.UUID,
        analyses: list[dict],
        critical_ply_set: set[int],
    ) -> None:
        """Store analysis results, replacing existing ones in a single transaction."""
        # Delete existing position analyses for this game
        await self.session.execute(
            delete(PositionAnalysis).where(PositionAnalysis.game_id == game_id)
        )

        # Insert new analyses
        for a in analyses:
            # Convert label string to enum
            label_map = {
                "best": Label.BEST,
                "good": Label.GOOD,
                "inaccuracy": Label.INACCURACY,
                "mistake": Label.MISTAKE,
                "blunder": Label.BLUNDER,
            }

            pa = PositionAnalysis(
                game_id=game_id,
                ply=a["ply"],
                fen=a["fen"],
                played_move=a["played_move"],
                eval_before_cp=a["eval_before_cp"],
                eval_before_mate=a["eval_before_mate"],
                eval_after_cp=a["eval_after_cp"],
                eval_after_mate=a["eval_after_mate"],
                eval_loss=a["eval_loss"],
                best_move=a["best_move"],
                pv=a["pv"],
                depth=a["depth"],
                nodes=a["nodes"],
                label=label_map[a["label"]],
                is_critical=a["ply"] in critical_ply_set,
            )
            self.session.add(pa)

        # Also store game moves if not present
        await self._store_game_moves(game_id, analyses)

        await self.session.flush()

    async def _store_game_moves(
        self,
        game_id: uuid.UUID,
        analyses: list[dict],
    ) -> None:
        """Store game moves for replay."""
        # Delete existing
        await self.session.execute(
            delete(GameMove).where(GameMove.game_id == game_id)
        )

        # We need the full move list from the PGN
        # For now, store what we have from analyses
        for a in analyses:
            gm = GameMove(
                game_id=game_id,
                ply=a["ply"],
                san="",  # Would need PGN parsing for SAN
                uci=a["played_move"],
                fen_before=a["fen"],
                fen_after="",  # Would need to compute
            )
            self.session.add(gm)


async def create_analysis_service(
    session: AsyncSession,
    engine_config: Optional[EngineConfig] = None,
) -> AnalysisService:
    """Factory to create AnalysisService with JobQueue."""
    job_queue = JobQueue(session)
    return AnalysisService(session, job_queue, engine_config)