from typing import Generic, TypeVar

from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.base import Base

ModelType = TypeVar("ModelType", bound=Base)


class BaseRepository(Generic[ModelType]):
    def __init__(self, model: type[ModelType], db: AsyncSession):
        self.model = model
        self.db = db

    async def get_by_id(self, id: str, user_id: str) -> ModelType | None:
        """Get a record by ID, scoped to user_id. Returns None if not found or not owned."""
        stmt = select(self.model).where(
            self.model.id == id,  # type: ignore[attr-defined]
            self.model.user_id == user_id  # type: ignore[attr-defined]
        )
        result = await self.db.execute(stmt)
        return result.scalar_one_or_none()

    async def get_all(self, user_id: str, skip: int = 0, limit: int = 100) -> list[ModelType]:
        """Get all records for a user."""
        stmt = select(self.model).where(self.model.user_id == user_id).offset(skip).limit(limit)  # type: ignore[attr-defined]
        result = await self.db.execute(stmt)
        return list(result.scalars().all())

    async def create(self, obj: ModelType) -> ModelType:
        """Create a new record."""
        self.db.add(obj)
        await self.db.flush()
        await self.db.refresh(obj)
        return obj

    async def delete(self, id: str, user_id: str) -> bool:
        """Delete a record by ID, scoped to user_id. Returns True if deleted."""
        stmt = delete(self.model).where(
            self.model.id == id,  # type: ignore[attr-defined]
            self.model.user_id == user_id  # type: ignore[attr-defined]
        )
        result = await self.db.execute(stmt)
        return bool(getattr(result, "rowcount", 0))  # type: ignore[return-value]

    async def count(self, user_id: str) -> int:
        """Count records for a user."""
        stmt = select(func.count()).select_from(self.model).where(self.model.user_id == user_id)  # type: ignore[attr-defined]
        result = await self.db.execute(stmt)
        return result.scalar_one()


class CrossUserRepository(Generic[ModelType]):
    """Repository for cross-user lookups that return 404 if not owned by user."""

    def __init__(self, model: type[ModelType], db: AsyncSession):
        self.model = model
        self.db = db

    async def get_by_id(self, id: str, user_id: str) -> ModelType | None:
        """Get a record by ID, but verify ownership. Returns None if not owned.

        Ownership may live on either ``user_id`` or ``owner_user_id``; a row
        whose owner column is NULL (orphaned) is owned by nobody.
        """
        stmt = select(self.model).where(self.model.id == id)  # type: ignore[attr-defined]
        result = await self.db.execute(stmt)
        obj = result.scalar_one_or_none()
        if obj is not None:
            owners = (
                getattr(obj, "user_id", None),
                getattr(obj, "owner_user_id", None),
            )
            if not any(owner is not None and str(owner) == str(user_id) for owner in owners):
                return None
        return obj
