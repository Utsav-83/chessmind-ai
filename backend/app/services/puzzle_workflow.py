"""Database workflow for extracting, verifying, and serving puzzles."""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any, Literal

import chess
from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.engine import EngineConfig
from app.models.analysis_job import AnalysisJob, JobStatus, JobType
from app.models.game import Game
from app.models.position_analysis import PositionAnalysis
from app.models.puzzle import (
    Difficulty,
    Puzzle,
    SideToMove,
    VerificationStatus,
)
from app.models.puzzle_attempt import AttemptStatus, PuzzleAttempt
from app.models.puzzle_hint_state import PuzzleHintState
from app.services.job_queue import JobQueue
from app.services.puzzle import is_candidate_label, primary_theme, verify_puzzle_position

RECENT_SOLVE_DAYS = 30

E2E_VERIFIED_PUZZLE_CATALOG: tuple[dict[str, Any], ...] = (
    {
        "id": uuid.UUID("55555555-5555-4555-8555-000000000001"),
        "fen": "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
        "theme": "back_rank_mate",
        "solution_json": {"solver_moves": ["a1a8"], "engine_replies": {}},
    },
    {
        "id": uuid.UUID("55555555-5555-4555-8555-000000000004"),
        "fen": "r1b1rqk1/pp3p1p/2n1p1pQ/3p3N/3P4/2PB4/P4PPP/R4RK1 w - - 3 18",
        "theme": "mate_in_n",
        "solution_json": {
            "solver_moves": ["h5f6", "h6h7"],
            "engine_replies": {"h5f6": "g8h8"},
        },
    },
)


def _missed_mate(position: PositionAnalysis, side: SideToMove) -> bool:
    before = position.eval_before_mate
    after = position.eval_after_mate
    if before is None:
        return False
    had_mate = before > 0 if side == SideToMove.WHITE else before < 0
    kept_mate = after is not None and (after > 0 if side == SideToMove.WHITE else after < 0)
    return had_mate and not kept_mate


def _job_response(job: AnalysisJob) -> dict[str, object]:
    return {
        "id": job.id,
        "game_id": job.game_id,
        "user_id": job.user_id,
        "status": job.status.value,
        "progress": job.progress,
        "job_type": job.job_type.value,
        "settings_json": job.settings_json,
        "engine_name": job.engine_name,
        "engine_version": job.engine_version,
        "depth": job.depth,
        "time_limit_ms": job.time_limit_ms,
        "multipv": job.multipv,
        "error": job.error,
        "created_at": job.created_at.isoformat(),
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "finished_at": job.finished_at.isoformat() if job.finished_at else None,
    }


class PuzzleWorkflow:
    def __init__(self, session: AsyncSession, engine_config: EngineConfig | None = None) -> None:
        self.session = session
        self.engine_config = engine_config or EngineConfig.from_env()
        self.queue = JobQueue(session)

    async def seed_e2e_verified_catalog(self) -> list[uuid.UUID]:
        """Engine-verify and idempotently insert the fixed real-mode E2E puzzles."""
        seeded_ids: list[uuid.UUID] = []
        for seed in E2E_VERIFIED_PUZZLE_CATALOG:
            verification = await verify_puzzle_position(seed["fen"], self.engine_config)
            verified_solution = verification.solution_json
            if (
                not verification.verified
                or verified_solution is None
                or verified_solution != seed["solution_json"]
                or verification.difficulty is None
            ):
                raise RuntimeError(
                    f"E2E puzzle {seed['id']} did not verify with the expected solution"
                )

            existing = await self.session.get(Puzzle, seed["id"])
            if existing is not None:
                matches_seed = (
                    existing.fen == seed["fen"]
                    and existing.theme == seed["theme"]
                    and existing.owner_user_id is None
                    and existing.source_game_id is None
                    and existing.source_position_id is None
                    and existing.side_to_move == SideToMove.WHITE
                    and existing.verification_status == VerificationStatus.VERIFIED
                    and existing.solution_json == seed["solution_json"]
                )
                if not matches_seed:
                    raise RuntimeError(f"E2E puzzle id {seed['id']} already has different data")
                seeded_ids.append(existing.id)
                continue

            board = chess.Board(seed["fen"])
            puzzle = Puzzle(
                id=seed["id"],
                source_game_id=None,
                source_position_id=None,
                owner_user_id=None,
                fen=seed["fen"],
                side_to_move=SideToMove.WHITE if board.turn == chess.WHITE else SideToMove.BLACK,
                theme=seed["theme"],
                difficulty=Difficulty(verification.difficulty),
                solution_json=verified_solution,
                verification_status=VerificationStatus.VERIFIED,
                verification_depth=verification.depth,
                engine_version=verification.engine_version,
            )
            self.session.add(puzzle)
            await self.session.flush()
            seeded_ids.append(puzzle.id)

        await self.session.commit()
        return seeded_ids

    async def enqueue_generation(
        self,
        game_id: uuid.UUID,
        user_id: uuid.UUID,
        theme: str | None = None,
    ) -> dict[str, object]:
        game_result = await self.session.execute(
            select(Game)
            .where(Game.id == game_id, Game.user_id == user_id)
            .with_for_update()
        )
        game = game_result.scalar_one_or_none()
        if game is None:
            return {"candidate_count": 0, "jobs": [], "not_found": True}

        positions_result = await self.session.execute(
            select(PositionAnalysis)
            .where(PositionAnalysis.game_id == game_id)
            .order_by(PositionAnalysis.ply)
        )
        positions = positions_result.scalars().all()
        existing_result = await self.session.execute(
            select(Puzzle.source_position_id).where(Puzzle.source_game_id == game_id)
        )
        existing_positions = {position_id for (position_id,) in existing_result.all()}

        jobs: list[AnalysisJob] = []
        for position in positions:
            if position.played_move is None:
                continue
            board = chess.Board(position.fen)
            side = SideToMove.WHITE if board.turn == chess.WHITE else SideToMove.BLACK
            missed_mate = _missed_mate(position, side)
            if not is_candidate_label(position.label.value, missed_mate):
                continue
            if position.id in existing_positions:
                continue
            detected_theme = primary_theme(board)
            if theme is not None and detected_theme != theme:
                continue

            puzzle = Puzzle(
                source_game_id=game.id,
                source_position_id=position.id,
                owner_user_id=game.user_id,
                fen=position.fen,
                side_to_move=side,
                theme=detected_theme,
                difficulty=Difficulty.MEDIUM,
                solution_json={},
                verification_status=VerificationStatus.PENDING,
            )
            self.session.add(puzzle)
            await self.session.flush()
            job = await self.queue.enqueue(
                game_id=game.id,
                user_id=user_id,
                job_type=JobType.PUZZLE_VERIFY,
                settings={"puzzle_id": str(puzzle.id)},
            )
            jobs.append(job)

        await self.session.commit()
        return {
            "candidate_count": len(jobs),
            "jobs": [_job_response(job) for job in jobs],
            "not_found": False,
        }

    async def run_verification_job(self, job_id: uuid.UUID) -> None:
        job = await self.queue.get_job(job_id)
        if job is None or job.status != JobStatus.RUNNING:
            return
        try:
            puzzle_id = uuid.UUID(job.settings_json["puzzle_id"])
            result = await self.session.execute(select(Puzzle).where(Puzzle.id == puzzle_id))
            puzzle = result.scalar_one_or_none()
            if puzzle is None:
                await self.queue.fail_job(job.id, "Puzzle candidate not found", retryable=False)
                await self.session.commit()
                return

            verification = await verify_puzzle_position(puzzle.fen, self.engine_config)
            puzzle.verification_depth = verification.depth
            puzzle.engine_version = verification.engine_version
            puzzle.verification_reason = verification.reason
            if verification.verified:
                puzzle.verification_status = VerificationStatus.VERIFIED
                puzzle.solution_json = verification.solution_json or {}
                if verification.difficulty is not None:
                    puzzle.difficulty = Difficulty(verification.difficulty)
            else:
                puzzle.solution_json = {}
                rejected_status = {
                    "ambiguous": VerificationStatus.REJECTED_AMBIGUOUS,
                    "unstable": VerificationStatus.REJECTED_UNSTABLE,
                    "not_winning": VerificationStatus.REJECTED_NOT_WINNING,
                    "illegal_solution": VerificationStatus.REJECTED_ILLEGAL_SOLUTION,
                }
                puzzle.verification_status = rejected_status[
                    verification.reason or "illegal_solution"
                ]
            await self.queue.complete_job(
                job.id,
                engine_name="Stockfish",
                engine_version=verification.engine_version,
            )
            job.depth = verification.depth
            await self.session.commit()
        except Exception as error:
            await self.queue.fail_job(job.id, f"Puzzle verification failed: {error}")
            await self.session.commit()
            raise

    async def next_puzzle(self, user_id: uuid.UUID) -> Puzzle | None:
        cutoff = datetime.now(UTC) - timedelta(days=RECENT_SOLVE_DAYS)
        recent_solved = (
            select(PuzzleAttempt.puzzle_id)
            .where(
                PuzzleAttempt.user_id == user_id,
                PuzzleAttempt.status == AttemptStatus.CORRECT,
                PuzzleAttempt.attempted_at >= cutoff,
            )
            .scalar_subquery()
        )
        stmt = (
            select(Puzzle)
            .where(
                Puzzle.verification_status == VerificationStatus.VERIFIED,
                or_(Puzzle.owner_user_id.is_(None), Puzzle.owner_user_id == user_id),
                ~Puzzle.id.in_(recent_solved),
            )
            .order_by(Puzzle.created_at, Puzzle.id)
            .limit(1)
        )
        result = await self.session.execute(stmt)
        return result.scalar_one_or_none()

    async def get_puzzle(self, puzzle_id: uuid.UUID, user_id: uuid.UUID) -> Puzzle | None:
        result = await self.session.execute(
            select(Puzzle).where(
                Puzzle.id == puzzle_id,
                Puzzle.verification_status == VerificationStatus.VERIFIED,
                or_(Puzzle.owner_user_id.is_(None), Puzzle.owner_user_id == user_id),
            )
        )
        return result.scalar_one_or_none()

    async def request_hint(
        self,
        puzzle: Puzzle,
        user_id: uuid.UUID,
    ) -> tuple[str, int, Literal["theme", "from_square"]]:
        result = await self.session.execute(
            select(PuzzleHintState).where(
                PuzzleHintState.user_id == user_id,
                PuzzleHintState.puzzle_id == puzzle.id,
            )
        )
        state = result.scalar_one_or_none()
        if state is None:
            state = PuzzleHintState(user_id=user_id, puzzle_id=puzzle.id, hints_used=0)
            self.session.add(state)
            await self.session.flush()
        state.hints_used += 1
        previous = await self.session.scalar(
            select(PuzzleAttempt)
            .where(PuzzleAttempt.puzzle_id == puzzle.id, PuzzleAttempt.user_id == user_id)
            .order_by(PuzzleAttempt.attempted_at.desc(), PuzzleAttempt.id.desc())
            .limit(1)
        )
        index = 0
        used = state.hints_used
        if previous and previous.status == AttemptStatus.IN_PROGRESS:
            index = len(previous.submitted_moves)
            used -= previous.hints_used
        if not index and used == 1:
            message = f"Theme: {puzzle.theme.replace('_', ' ')}"
            level: Literal["theme", "from_square"] = "theme"
        else:
            move = puzzle.solution_json["solver_moves"][index]
            if used >= (2 if index else 3):
                message = f"Play from {move[:2]} to {move[2:4]}."
            else:
                message = f"Move the piece on {move[:2]}."
            level = "from_square"
        await self.session.commit()
        return message, state.hints_used, level

    async def submit_attempt(
        self,
        puzzle: Puzzle,
        user_id: uuid.UUID,
        submitted_moves: list[str],
        duration_ms: int | None,
        give_up: bool,
    ) -> PuzzleAttempt:
        solver_moves: list[str] = puzzle.solution_json.get("solver_moves", [])
        engine_replies: dict[str, str] = puzzle.solution_json.get("engine_replies", {})
        board = chess.Board(puzzle.fen)
        accepted: list[str] = []
        engine_reply: str | None = None
        status: AttemptStatus = AttemptStatus.INCORRECT
        effective_submitted_moves = submitted_moves

        if not give_up and submitted_moves:
            previous_result = await self.session.execute(
                select(PuzzleAttempt)
                .where(
                    PuzzleAttempt.puzzle_id == puzzle.id,
                    PuzzleAttempt.user_id == user_id,
                )
                .order_by(PuzzleAttempt.attempted_at.desc(), PuzzleAttempt.id.desc())
                .limit(1)
            )
            previous_attempt = previous_result.scalar_one_or_none()
            if previous_attempt and previous_attempt.status == AttemptStatus.IN_PROGRESS:
                previous_moves = previous_attempt.submitted_moves
                if submitted_moves[: len(previous_moves)] == previous_moves:
                    # The UI may resend the full attempt-so-far on each move.
                    effective_submitted_moves = submitted_moves
                elif len(previous_moves) < len(solver_moves):
                    # API clients may submit only the newly played solver move.
                    # Resume after replaying each accepted move and its stored
                    # opponent reply, then append only a genuine continuation.
                    continuation_board = chess.Board(puzzle.fen)
                    replayed = True
                    for index, previous_move_uci in enumerate(previous_moves):
                        previous_move = chess.Move.from_uci(previous_move_uci)
                        if previous_move not in continuation_board.legal_moves:
                            replayed = False
                            break
                        continuation_board.push(previous_move)
                        if index + 1 < len(solver_moves):
                            reply_uci = engine_replies.get(previous_move_uci)
                            if not reply_uci:
                                replayed = False
                                break
                            reply_move = chess.Move.from_uci(reply_uci)
                            if reply_move not in continuation_board.legal_moves:
                                replayed = False
                                break
                            continuation_board.push(reply_move)

                    if replayed:
                        next_move_text = submitted_moves[0]
                        try:
                            next_move = chess.Move.from_uci(next_move_text)
                            next_move_is_legal = next_move in continuation_board.legal_moves
                        except ValueError:
                            try:
                                next_move = continuation_board.parse_san(next_move_text)
                                next_move_is_legal = True
                            except ValueError:
                                next_move_is_legal = False
                        next_solver_index = len(previous_moves)
                        if (
                            next_move_is_legal
                            and next_solver_index < len(solver_moves)
                            and next_move.uci() == solver_moves[next_solver_index]
                        ):
                            effective_submitted_moves = [*previous_moves, *submitted_moves]

        if not give_up:
            for index, submitted in enumerate(effective_submitted_moves):
                try:
                    parsed = chess.Move.from_uci(submitted)
                    canonical = parsed.uci()
                except ValueError:
                    try:
                        parsed = board.parse_san(submitted)
                        canonical = parsed.uci()
                    except ValueError as error:
                        raise ValueError(f"Illegal move at step {index + 1}") from error
                if parsed not in board.legal_moves:
                    raise ValueError(f"Illegal move at step {index + 1}")
                if index >= len(solver_moves) or canonical != solver_moves[index]:
                    status = AttemptStatus.INCORRECT
                    break
                accepted.append(canonical)
                board.push(parsed)
                if index + 1 < len(solver_moves):
                    engine_reply = engine_replies.get(canonical)
                    if not engine_reply:
                        raise ValueError("Puzzle solution has no engine reply for this step")
                    reply_move = chess.Move.from_uci(engine_reply)
                    if reply_move not in board.legal_moves:
                        raise ValueError("Stored engine reply is illegal")
                    board.push(reply_move)

            else:
                if submitted_moves and len(accepted) == len(solver_moves):
                    status = AttemptStatus.CORRECT
                elif submitted_moves and len(accepted) == len(submitted_moves):
                    status = AttemptStatus.IN_PROGRESS
                else:
                    status = AttemptStatus.INCORRECT
        else:
            status = AttemptStatus.GAVE_UP

        hint_result = await self.session.execute(
            select(PuzzleHintState).where(
                PuzzleHintState.user_id == user_id,
                PuzzleHintState.puzzle_id == puzzle.id,
            )
        )
        hint_state = hint_result.scalar_one_or_none()
        hints_used = hint_state.hints_used if hint_state else 0
        if status in {AttemptStatus.CORRECT, AttemptStatus.GAVE_UP}:
            await self.session.execute(
                delete(PuzzleHintState).where(
                    PuzzleHintState.user_id == user_id,
                    PuzzleHintState.puzzle_id == puzzle.id,
                )
            )

        reveal = status in {AttemptStatus.CORRECT, AttemptStatus.GAVE_UP}
        attempt = PuzzleAttempt(
            puzzle_id=puzzle.id,
            user_id=user_id,
            submitted_moves=(
                accepted
                if status == AttemptStatus.IN_PROGRESS
                else effective_submitted_moves
            ),
            is_correct=status == AttemptStatus.CORRECT,
            hints_used=hints_used,
            duration_ms=duration_ms,
            status=status,
            engine_reply=engine_reply if status == AttemptStatus.IN_PROGRESS else None,
            solution_json=puzzle.solution_json if reveal else None,
        )
        self.session.add(attempt)
        await self.session.commit()
        return attempt
