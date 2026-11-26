"""Authenticated puzzle generation and play routes."""

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user, get_db
from app.models.puzzle import Puzzle
from app.models.puzzle_attempt import PuzzleAttempt
from app.models.user import User
from app.schemas.puzzle import (
    GeneratePuzzleRequest,
    PuzzleAttemptRequest,
    PuzzleAttemptResponse,
    PuzzleGenerationResponse,
    PuzzleHintResponse,
    PuzzleResponse,
)
from app.services.puzzle_workflow import PuzzleWorkflow

router = APIRouter(prefix="/puzzles", tags=["puzzles"])
games_router = APIRouter(prefix="/games", tags=["puzzles"])


def _puzzle_response(puzzle: Puzzle) -> PuzzleResponse:
    return PuzzleResponse(
        id=puzzle.id,
        source_game_id=puzzle.source_game_id,
        source_position_id=puzzle.source_position_id,
        owner_user_id=puzzle.owner_user_id,
        fen=puzzle.fen,
        side_to_move=puzzle.side_to_move.value,
        theme=puzzle.theme,
        difficulty=puzzle.difficulty.value,
        verification_status="verified",
    )


def _attempt_response(attempt: PuzzleAttempt) -> PuzzleAttemptResponse:
    return PuzzleAttemptResponse(
        id=attempt.id,
        puzzle_id=attempt.puzzle_id,
        submitted_moves=attempt.submitted_moves,
        is_correct=attempt.is_correct,
        hints_used=attempt.hints_used,
        duration_ms=attempt.duration_ms,
        attempted_at=attempt.attempted_at.isoformat(),
        status=attempt.status.value,
        engine_reply=attempt.engine_reply,
        solution_json=attempt.solution_json,
    )


@router.get("/next", response_model=PuzzleResponse, operation_id="nextPuzzle")
async def next_puzzle(
    current_user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)
) -> PuzzleResponse:
    puzzle = await PuzzleWorkflow(db).next_puzzle(current_user.id)
    if puzzle is None:
        raise HTTPException(status_code=404, detail="No puzzle available")
    return _puzzle_response(puzzle)


@games_router.post(
    "/{game_id}/puzzles/generate",
    response_model=PuzzleGenerationResponse,
    status_code=status.HTTP_202_ACCEPTED,
    operation_id="generatePuzzle",
)
async def generate_puzzles(
    game_id: uuid.UUID,
    request: GeneratePuzzleRequest = GeneratePuzzleRequest(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PuzzleGenerationResponse:
    result = await PuzzleWorkflow(db).enqueue_generation(game_id, current_user.id, request.theme)
    if result.pop("not_found"):
        raise HTTPException(status_code=404, detail="Game not found")
    return PuzzleGenerationResponse.model_validate(result)


@router.post("/{puzzle_id}/hint", response_model=PuzzleHintResponse, operation_id="puzzleHint")
async def puzzle_hint(
    puzzle_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PuzzleHintResponse:
    workflow = PuzzleWorkflow(db)
    puzzle = await workflow.get_puzzle(puzzle_id, current_user.id)
    if puzzle is None:
        raise HTTPException(status_code=404, detail="Puzzle not found")
    hint, hints_used, hint_level = await workflow.request_hint(puzzle, current_user.id)
    return PuzzleHintResponse(hint=hint, hints_used=hints_used, hint_level=hint_level)


@router.post(
    "/{puzzle_id}/attempts",
    response_model=PuzzleAttemptResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="submitPuzzleAttempt",
)
async def submit_puzzle_attempt(
    puzzle_id: uuid.UUID,
    request: PuzzleAttemptRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PuzzleAttemptResponse:
    workflow = PuzzleWorkflow(db)
    puzzle = await workflow.get_puzzle(puzzle_id, current_user.id)
    if puzzle is None:
        raise HTTPException(status_code=404, detail="Puzzle not found")
    try:
        attempt = await workflow.submit_attempt(
            puzzle,
            current_user.id,
            request.submitted_moves,
            request.duration_ms,
            request.give_up,
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return _attempt_response(attempt)
