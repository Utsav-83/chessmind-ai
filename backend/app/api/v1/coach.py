"""Coach API routes."""

import json
import uuid
from typing import AsyncGenerator, Union

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.deps import get_current_user, get_db
from app.models.game import Game
from app.models.user import User
from app.services.coach import create_coach_service

router = APIRouter(prefix="/coach", tags=["coach"])


class CoachChatRequest(BaseModel):
    message: str = Field(..., min_length=1)
    game_id: uuid.UUID
    stream: bool = Field(default=False, description="Stream the response")


class CoachChatResponse(BaseModel):
    answer: str
    insufficient_evidence: bool
    references: list[str]
    evidence_plies: list[int]


@router.post(
    "/chat",
    operation_id="coachChat",
    response_model=CoachChatResponse,
    responses={
        200: {
            "content": {
                "application/json": {"schema": {"$ref": "#/components/schemas/CoachChatResponse"}},
                "text/event-stream": {"schema": {"type": "string"}},
            },
            "description": "Returns JSON when stream=false, SSE stream when stream=true",
        },
        404: {"description": "Game not found"},
    },
)
async def coach_chat(
    request: CoachChatRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> Union[CoachChatResponse, StreamingResponse]:
    """Ask the game-aware AI coach."""
    # Verify game exists and belongs to user
    stmt = select(Game).where(Game.id == request.game_id, Game.user_id == current_user.id)
    game_result = await db.execute(stmt)
    game = game_result.scalar_one_or_none()

    if game is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"error": {"code": "NOT_FOUND", "message": "Game not found", "request_id": ""}},
        )

    coach_service = await create_coach_service(db)

    if request.stream:
        async def event_generator() -> AsyncGenerator[str, None]:
            async for chunk in coach_service.chat_stream(
                game_id=request.game_id,
                user_id=current_user.id,
                message=request.message,
            ):
                if chunk["type"] == "delta":
                    yield f"data: {json.dumps({'type': 'delta', 'content': chunk['content']})}\n\n"
                elif chunk["type"] == "done":
                    yield f"data: {json.dumps({'type': 'done', 'payload': chunk['payload']})}\n\n"
            yield "data: [DONE]\n\n"

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
            },
        )

    coach_result = await coach_service.chat(
        game_id=request.game_id,
        user_id=current_user.id,
        message=request.message,
    )

    return CoachChatResponse(
        answer=coach_result["answer"],
        insufficient_evidence=coach_result["insufficient_evidence"],
        references=coach_result["references"],
        evidence_plies=coach_result["evidence_plies"],
    )