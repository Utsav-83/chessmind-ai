
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.game import Game
from app.repositories.base import BaseRepository


class GameRepository(BaseRepository[Game]):
    def __init__(self, db: AsyncSession):
        super().__init__(Game, db)

    async def get_by_id_with_moves(self, game_id: str, user_id: str) -> Game | None:
        """Get game by ID with moves loaded, scoped to user."""
        stmt = (
            select(Game)
            .options(selectinload(Game.moves))
            .where(Game.id == game_id, Game.user_id == user_id)
        )
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_id_unscoped(self, game_id: str) -> Game | None:
        """Get game by ID without user scoping (for internal use)."""
        stmt = select(Game).where(Game.id == game_id)
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_by_id_with_moves_unscoped(self, game_id: str) -> Game | None:
        """Get game by ID with moves, without user scoping."""
        stmt = (
            select(Game)
            .options(selectinload(Game.moves))
            .where(Game.id == game_id)
        )
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def list_games(
        self, user_id: str, page: int = 1, page_size: int = 20
    ) -> tuple[list[Game], int]:
        """List games for user with pagination. Returns (games, total_count)."""
        # Count total
        count_stmt = select(func.count()).select_from(Game).where(Game.user_id == user_id)
        total = (await self.db.execute(count_stmt)).scalar_one()

        # Get paginated results
        stmt = (
            select(Game)
            .where(Game.user_id == user_id)
            .order_by(Game.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
        result = await self.db.execute(stmt)
        games = list(result.scalars().all())
        return games, total
