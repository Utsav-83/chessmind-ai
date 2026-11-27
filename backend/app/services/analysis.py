"""Analysis service: orchestrates game analysis using the engine layer."""

import uuid
from dataclasses import replace
from io import StringIO
from typing import Literal

import chess
import chess.pgn
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.engine import (
    AnalysisResult,
    BestMove,
    EngineConfig,
    EngineCrashError,
    EngineError,
    EngineInfo,
    analyze_position,
)
from app.engine.math import (
    DEFAULT_K,
    DEFAULT_THRESHOLDS,
    LabelThresholds,
    classify_move_for_mover,
    detect_critical_moments,
    win_probability,
)
from app.models.analysis_job import AnalysisJob, JobStatus, JobType
from app.models.game import Game
from app.models.position_analysis import Label, PositionAnalysis
from app.services.job_queue import JobQueue


class AnalysisError(Exception):
    """Raised for analysis errors."""
    pass


class InvalidPGNError(AnalysisError):
    """Raised when PGN is invalid or cannot be parsed."""
    pass


def _terminal_position_result(board: chess.Board, engine_id_name: str) -> AnalysisResult:
    """Return a deterministic White-perspective score for a terminal board."""
    outcome = board.outcome()
    if outcome is None or outcome.winner is None:
        score_cp = 0
    else:
        # ±10000 cp is the saturated D4 win-probability score; avoid inventing
        # a mate distance for a game that is already over.
        score_cp = 10_000 if outcome.winner == chess.WHITE else -10_000

    return AnalysisResult(
        info=EngineInfo(score_cp=score_cp, depth=0, nodes=0, pv=()),
        bestmove=BestMove(move=""),
        engine_id_name=engine_id_name,
    )


class AnalysisService:
    """Service for analyzing chess games."""

    def __init__(
        self,
        session: AsyncSession,
        job_queue: JobQueue,
        engine_config: EngineConfig | None = None,
        thresholds: LabelThresholds | None = None,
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
        depth: int | None = None,
        multipv: int | None = None,
        plies: list[int] | None = None,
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
        effective_depth = depth if depth is not None else self.engine_config.depth
        if effective_depth is None:
            effective_depth = 16
        settings = {
            "depth": effective_depth,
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

            settings = job.settings_json
            target_plies = settings.get("plies")
            effective_depth = settings.get("depth")
            if effective_depth is None:
                effective_depth = self.engine_config.depth
            if effective_depth is None:
                effective_depth = 16
            configured_multipv = settings.get("multipv") or self.engine_config.multipv
            analysis_config = replace(
                self.engine_config,
                multipv=max(2, configured_multipv),
            )
            board = parsed_game.board()
            moves = list(parsed_game.mainline_moves())
            boards = [board.copy()]
            for move in moves:
                board.push(move)
                boards.append(board.copy())

            selected_plies = (
                set(range(1, len(moves) + 1))
                if target_plies is None
                else {ply for ply in target_plies if 1 <= ply <= len(moves)}
            )
            if not selected_plies:
                await self.job_queue.complete_job(job_id)
                await self.session.commit()
                return

            # Analyze each distinct board position once. Move labels compare the
            # engine result before a move with the result after it, so adjacent
            # moves reuse the shared position result (N plies = N+1 calls).
            position_indices = (
                set(range(len(boards)))
                if target_plies is None
                else {index for ply in selected_plies for index in (ply - 1, ply)}
            )
            ordered_indices = sorted(position_indices)
            total_positions = len(ordered_indices)

            # Update job with engine info
            await self.job_queue.update_progress(
                job_id,
                0.0,
                engine_name="Stockfish",  # Will be updated with actual version
                engine_version="unknown",
            )
            await self.session.commit()

            # Analyze each board position once and retain White-perspective scores.
            position_results = {}
            engine_version = "unknown"

            for i, index in enumerate(ordered_indices):
                try:
                    if boards[index].is_game_over():
                        result = _terminal_position_result(boards[index], engine_version)
                    else:
                        result = await analyze_position(
                            boards[index],
                            config=analysis_config,
                            depth=effective_depth,
                        )
                        engine_version = result.engine_id_name
                    position_results[index] = result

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
                    await self.job_queue.fail_job(job_id, f"Engine error at position {index}: {e}")
                    await self.session.commit()
                    return

            def build_move_analyses() -> list[dict]:
                move_results: list[dict] = []
                for ply in sorted(selected_plies):
                    before = position_results[ply - 1]
                    after = position_results[ply]
                    move = moves[ply - 1]
                    side: Literal["white", "black"] = (
                        "white" if boards[ply - 1].turn == chess.WHITE else "black"
                    )
                    classification = classify_move_for_mover(
                        eval_before_cp=before.info.score_cp,
                        eval_before_mate=before.info.score_mate,
                        eval_after_cp=after.info.score_cp,
                        eval_after_mate=after.info.score_mate,
                        side_to_move=side,
                        played_move_is_best=(move.uci() == before.bestmove.move),
                        thresholds=self.thresholds,
                        k=DEFAULT_K,
                    )
                    variations = before.variations
                    second_best = variations[1] if len(variations) > 1 else None
                    second_best_gap = None
                    if second_best is not None:
                        best_wp = win_probability(
                            before.info.score_cp,
                            before.info.score_mate,
                            side,
                        )
                        second_wp = win_probability(
                            second_best.score_cp,
                            second_best.score_mate,
                            side,
                        )
                        second_best_gap = best_wp - second_wp
                    move_results.append({
                        "ply": ply,
                        "side_to_move": side,
                        "fen": boards[ply - 1].fen(),
                        "played_move": move.uci(),
                        "best_move": before.bestmove.move,
                        "second_best_gap": second_best_gap,
                        "pv": list(before.info.pv),
                        "eval_before_cp": before.info.score_cp,
                        "eval_before_mate": before.info.score_mate,
                        "eval_after_cp": after.info.score_cp,
                        "eval_after_mate": after.info.score_mate,
                        "eval_loss": classification.loss,
                        "label": classification.label,
                        "missed_mate": classification.missed_mate,
                        "allowed_mate": classification.allowed_mate,
                        "depth": before.info.depth or effective_depth,
                        "nodes": before.info.nodes or 0,
                    })
                return move_results

            move_analyses = build_move_analyses()
            preliminary_critical_moments = detect_critical_moments(
                move_analyses, self.thresholds, DEFAULT_K
            )

            if preliminary_critical_moments:
                deeper_indices = {
                    index
                    for moment in preliminary_critical_moments
                    for index in (moment.ply - 1, moment.ply)
                }
                deeper_depth = effective_depth + 4
                for index in sorted(deeper_indices):
                    if boards[index].is_game_over():
                        deeper_result = _terminal_position_result(
                            boards[index], engine_version
                        )
                    else:
                        deeper_result = await analyze_position(
                            boards[index],
                            config=analysis_config,
                            depth=deeper_depth,
                        )
                        engine_version = deeper_result.engine_id_name
                    position_results[index] = deeper_result

                # Shared positions may affect adjacent moves too, so classify
                # all selected plies again from the retained deeper results.
                move_analyses = build_move_analyses()

            critical_moments = detect_critical_moments(
                move_analyses, self.thresholds, DEFAULT_K
            )
            critical_ply_set = {cm.ply for cm in critical_moments}

            analyses: list[dict] = []
            if target_plies is None:
                initial = position_results[0]
                initial_cp = initial.info.score_cp
                initial_mate = initial.info.score_mate
                analyses.append({
                    "ply": 0,
                    "side_to_move": "white" if boards[0].turn == chess.WHITE else "black",
                    "fen": boards[0].fen(),
                    "played_move": None,
                    "best_move": initial.bestmove.move,
                    "pv": list(initial.info.pv),
                    "eval_before_cp": initial_cp,
                    "eval_before_mate": initial_mate,
                    "eval_after_cp": initial_cp,
                    "eval_after_mate": initial_mate,
                    "eval_loss": 0.0,
                    "label": "best",
                    "missed_mate": False,
                    "allowed_mate": False,
                    "depth": initial.info.depth or effective_depth,
                    "nodes": initial.info.nodes or 0,
                })
            analyses.extend(move_analyses)

            # Store results in database - replace existing position_analyses in one transaction
            await self._store_analysis_results(game.id, analyses, critical_ply_set)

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

        await self.session.flush()

async def create_analysis_service(
    session: AsyncSession,
    engine_config: EngineConfig | None = None,
) -> AnalysisService:
    """Factory to create AnalysisService with JobQueue."""
    job_queue = JobQueue(session)
    return AnalysisService(session, job_queue, engine_config)
