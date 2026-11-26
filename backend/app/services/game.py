import uuid
from datetime import date

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import audit_log
from app.core.exceptions import ChessMindException, ErrorCodes
from app.models.game import Game
from app.models.game_move import GameMove
from app.repositories.game import GameRepository
from app.schemas.game import MoveResponse
from app.services.pgn import (
    assert_pgn_size,
    decode_utf8,
    extract_metadata,
    extract_moves,
    normalize_pgn,
    verify_fen_sequence,
)


class GameService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.repo = GameRepository(db)

    async def upload_game(
        self,
        user_id: str,
        file_data: bytes,
        user_color: str | None = None,
        *,
        commit: bool = True,
    ) -> tuple[Game, list[MoveResponse]]:
        """Upload and validate a PGN game file."""
        # Validate size
        assert_pgn_size(len(file_data))

        # Decode UTF-8
        pgn_text = decode_utf8(file_data)

        # Validate and extract moves
        try:
            parsed_moves = extract_moves(pgn_text)
        except Exception as e:
            if hasattr(e, 'code'):
                raise e
            raise ChessMindException(ErrorCodes.INVALID_PGN, str(e), 422) from None

        # Verify FEN sequence consistency
        verify_fen_sequence(parsed_moves)

        # Extract metadata
        metadata = extract_metadata(pgn_text)

        # Normalize PGN for storage
        normalized_pgn = normalize_pgn(pgn_text)

        # Determine user_color
        if user_color not in ("white", "black", "unknown"):
            user_color = "unknown"

        # Create game record (explicit id: moves below need game.id before flush)
        game = Game(
            id=uuid.uuid4(),
            user_id=uuid.UUID(user_id),
            source_type="upload",
            source_name=None,
            source_url=None,
            players=metadata.players,
            event=metadata.event,
            played_at=date.fromisoformat(metadata.played_at) if metadata.played_at else None,
            round=metadata.round,
            result=metadata.result,
            user_color=user_color,
            pgn_text=normalized_pgn,
        )

        # Create moves
        moves = [
            GameMove(
                game_id=game.id,
                ply=move.ply,
                san=move.san,
                uci=move.uci,
                fen_before=move.fen_before,
                fen_after=move.fen_after,
            )
            for move in parsed_moves
        ]

        self.db.add(game)
        self.db.add_all(moves)
        await self.db.flush()

        # Audit log
        await audit_log(
            self.db,
            user_id=uuid.UUID(user_id),
            event_type="game_upload",
            entity_type="game",
            entity_id=game.id,
            metadata={
                "event": metadata.event,
                "players": metadata.players,
                "result": metadata.result,
                "move_count": len(parsed_moves),
            },
        )

        if commit:
            await self.db.commit()
            await self.db.refresh(game)

        # Convert to response moves
        response_moves = [
            MoveResponse(
                ply=move.ply,
                san=move.san,
                uci=move.uci,
                fen_before=move.fen_before,
                fen_after=move.fen_after,
            )
            for move in moves
        ]

        return game, response_moves

    async def get_game(self, game_id: str, user_id: str) -> tuple[Game, list[MoveResponse]] | None:
        """Get game by ID with moves."""
        game = await self.repo.get_by_id_with_moves(game_id, user_id)
        if not game:
            return None

        moves = [
            MoveResponse(
                ply=move.ply,
                san=move.san,
                uci=move.uci,
                fen_before=move.fen_before,
                fen_after=move.fen_after,
            )
            for move in game.moves
        ]
        return game, moves

    async def get_game_unscoped(self, game_id: str) -> tuple[Game, list[MoveResponse]] | None:
        """Get game by ID without user scoping."""
        game = await self.repo.get_by_id_with_moves_unscoped(game_id)
        if not game:
            return None

        moves = [
            MoveResponse(
                ply=move.ply,
                san=move.san,
                uci=move.uci,
                fen_before=move.fen_before,
                fen_after=move.fen_after,
            )
            for move in game.moves
        ]
        return game, moves

    async def list_games(
        self,
        user_id: str,
        page: int = 1,
        page_size: int = 20,
    ) -> tuple[list[Game], int]:
        """List games for user with pagination."""
        return await self.repo.list_games(user_id, page, page_size)

    async def delete_game(self, game_id: str, user_id: str) -> bool:
        """Delete a game and all its associated data."""
        game = await self.repo.get_by_id(game_id, user_id)
        if not game:
            return False

        await audit_log(
            self.db,
            user_id=uuid.UUID(user_id),
            event_type="game_delete",
            entity_type="game",
            entity_id=game.id,
            metadata={"pgn_text_length": len(game.pgn_text)},
        )

        await self.db.delete(game)
        await self.db.commit()
        return True
