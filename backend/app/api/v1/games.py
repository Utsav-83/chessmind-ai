
from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
    status,
)
from jose import JWTError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.schemas.game import GameListResponse, GamePageResponse, GameUploadResponse, PageMeta
from app.services.game import GameService

router = APIRouter(prefix="/games", tags=["games"])


@router.post(
    "/upload",
    response_model=GameUploadResponse,
    status_code=status.HTTP_201_CREATED,
    operation_id="uploadGame",
    responses={
        201: {"description": "Game uploaded successfully"},
        401: {"description": "Not authenticated"},
        413: {"description": "File too large"},
        422: {"description": "Validation error"},
    },
)
async def upload_game(
    request: Request,
    file: UploadFile = File(...),
    user_color: str | None = Form(None),
    db: AsyncSession = Depends(get_db),
) -> GameUploadResponse:
    """Upload a PGN game file."""
    # Get user_id from cookie (set by auth middleware)
    from app.core.config import get_settings
    settings = get_settings()
    token = request.cookies.get(settings.COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    from jose import jwt
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token") from None

    # Read file
    file_data = await file.read()

    # Upload game; ChessMindException propagates to the app-level handler,
    # which renders the contract error envelope (e.g. INVALID_PGN, 422).
    game_service = GameService(db)
    game, moves = await game_service.upload_game(user_id, file_data, user_color)

    return GameUploadResponse(
        id=game.id,
        user_id=game.user_id,
        source_type=game.source_type,
        source_name=game.source_name,
        source_url=game.source_url,
        players=game.players,
        event=game.event,
        played_at=game.played_at,
        round=game.round,
        result=game.result,
        user_color=game.user_color,
        pgn_text=game.pgn_text,
        moves=moves,
        created_at=game.created_at,
    )


@router.get(
    "",
    response_model=GamePageResponse,
    operation_id="listGames",
    responses={
        200: {"description": "List of games"},
        401: {"description": "Not authenticated"},
    },
)
async def list_games(
    request: Request,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> GamePageResponse:
    """List games for current user."""
    from app.core.config import get_settings
    settings = get_settings()
    token = request.cookies.get(settings.COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    from jose import JWTError, jwt
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token") from None

    game_service = GameService(db)
    games, total = await game_service.list_games(user_id, page, page_size)

    items = []
    for game in games:
        items.append(GameListResponse(
            id=game.id,
            source_type=game.source_type,
            source_name=game.source_name,
            source_url=game.source_url,
            players=game.players,
            event=game.event,
            played_at=game.played_at,
            round=game.round,
            result=game.result,
            user_color=game.user_color,
            pgn_text=game.pgn_text,
            moves=[],  # Don't include moves in list view
            created_at=game.created_at,
        ))

    return GamePageResponse(
        items=items,
        pagination=PageMeta(page=page, page_size=page_size, total=total),
    )


@router.get(
    "/{game_id}",
    operation_id="getGame",
    responses={
        200: {"description": "Game details"},
        401: {"description": "Not authenticated"},
        404: {"description": "Game not found"},
    },
)
async def get_game(
    request: Request,
    game_id: str,
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Get game details and moves."""
    from app.core.config import get_settings
    settings = get_settings()
    token = request.cookies.get(settings.COOKIE_NAME)
    if not token:
        raise HTTPException(status_code=401, detail="Not authenticated")

    from jose import JWTError, jwt
    try:
        payload = jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
        user_id = payload.get("sub")
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
    except JWTError:
        raise HTTPException(status_code=401, detail="Invalid token") from None

    game_service = GameService(db)
    result = await game_service.get_game(game_id, user_id)
    if not result:
        raise HTTPException(status_code=404, detail="Game not found.")

    game, moves = result
    return {
        "id": game.id,
        "user_id": game.user_id,
        "source_type": game.source_type,
        "source_name": game.source_name,
        "source_url": game.source_url,
        "players": game.players,
        "event": game.event,
        "played_at": game.played_at,
        "round": game.round,
        "result": game.result,
        "user_color": game.user_color,
        "pgn_text": game.pgn_text,
        "moves": moves,
        "created_at": game.created_at,
    }
