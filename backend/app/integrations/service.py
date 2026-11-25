"""Integration service: manages platform connections and game imports."""

import uuid
from datetime import UTC, datetime
from typing import Literal

import httpx
from sqlalchemy import delete, func, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.audit import audit_log
from app.core.config import get_settings
from app.integrations.chess_com import ChessComClient
from app.integrations.client import (
    PlatformClient,
    PlatformUnavailable,
    RateLimited,
    UserNotFound,
)
from app.integrations.lichess import LichessClient
from app.models.game import Game, UserColor
from app.models.integration_account import (
    IntegrationAccount,
    SyncErrorCode,
    SyncStatus,
)
from app.models.integration_game import (
    Colour as IGColour,
)
from app.models.integration_game import (
    IntegrationGame,
)
from app.models.integration_game import (
    Result as IGResult,
)
from app.models.integration_game import (
    TimeClass as IGTimeClass,
)
from app.services.game import GameService


class AlreadyLinkedError(ValueError):
    """Unique (user_id, platform, lower(username)) violated — mapped to ALREADY_LINKED."""


class IntegrationService:
    """Service for managing platform integrations and game imports."""

    def __init__(self, db: AsyncSession):
        self.db = db
        self.settings = get_settings()

    def _get_client(self, platform: str) -> PlatformClient:
        """Get platform client instance."""
        if platform == "chess_com":
            return ChessComClient(
                http_client=httpx.AsyncClient(),
                contact_email=self.settings.CONTACT_EMAIL,
            )
        if platform == "lichess":
            return LichessClient(
                http_client=httpx.AsyncClient(),
                contact_email=self.settings.CONTACT_EMAIL,
                token=self.settings.LICHESS_TOKEN,
            )
        raise ValueError(f"Unknown platform: {platform}")

    async def connect_account(
        self,
        user_id: uuid.UUID,
        platform: Literal["chess_com", "lichess"],
        username: str,
    ) -> IntegrationAccount:
        """Connect a platform account to the user."""
        client = self._get_client(platform)

        existing = await self.db.execute(
            select(IntegrationAccount).where(
                IntegrationAccount.user_id == user_id,
                IntegrationAccount.platform == platform,
                func.lower(IntegrationAccount.username) == username.lower(),
            )
        )
        if existing.scalar_one_or_none():
            raise AlreadyLinkedError("Account already linked")

        try:
            profile = await client.get_profile(username)
            ratings = await client.get_ratings(username)
        except UserNotFound:
            raise ValueError("User not found on platform") from None
        except RateLimited:
            raise ValueError("Platform rate limited, try again later") from None
        except PlatformUnavailable:
            raise ValueError("Platform temporarily unavailable") from None

        count_result = await self.db.execute(
            select(func.count())
            .select_from(IntegrationAccount)
            .where(IntegrationAccount.user_id == user_id)
        )
        existing_count = int(count_result.scalar() or 0)
        if existing_count >= 5:
            raise ValueError("Maximum of 5 platform accounts per user")

        profile_dict = {
            "platform_user_id": profile.platform_user_id,
            "username": profile.username,
            "display_name": profile.display_name,
            "country": profile.country,
            "avatar_url": profile.avatar_url,
            "title": profile.title,
            "join_date": profile.join_date.isoformat() if profile.join_date else None,
            "last_online": profile.last_online.isoformat() if profile.last_online else None,
            "counts": profile.counts,
        }

        account = IntegrationAccount(
            user_id=user_id,
            platform=platform,
            username=username.lower(),
            platform_user_id=profile.platform_user_id,
            profile=profile_dict,
            ratings=ratings.ratings,
            sync_status=SyncStatus.IDLE,
            sync_error_code=None,
            imported_count=0,
        )
        self.db.add(account)
        try:
            await self.db.flush()
        except IntegrityError as exc:
            await self.db.rollback()
            raise AlreadyLinkedError("Account already linked") from exc

        await audit_log(
            self.db,
            user_id=user_id,
            event_type="account_linked",
            entity_type="integration_account",
            entity_id=account.id,
            metadata={"platform": platform, "username": username},
        )

        await self.db.commit()
        await self.db.refresh(account)
        return account

    async def list_accounts(self, user_id: uuid.UUID) -> list[IntegrationAccount]:
        """List user's connected platform accounts."""
        result = await self.db.execute(
            select(IntegrationAccount).where(IntegrationAccount.user_id == user_id)
        )
        return list(result.scalars().all())

    async def get_account(
        self, account_id: uuid.UUID, user_id: uuid.UUID
    ) -> IntegrationAccount | None:
        """Get integration account by ID."""
        result = await self.db.execute(
            select(IntegrationAccount).where(
                IntegrationAccount.id == account_id,
                IntegrationAccount.user_id == user_id,
            )
        )
        return result.scalar_one_or_none()

    async def delete_account(
        self,
        account_id: uuid.UUID,
        user_id: uuid.UUID,
        delete_games: bool = False,
    ) -> bool:
        """Unlink a platform account."""
        account = await self.get_account(account_id, user_id)
        if not account:
            return False

        if delete_games:
            # Detach/delete integration games for this account
            await self.db.execute(
                delete(IntegrationGame).where(IntegrationGame.account_id == account_id)
            )
            # Delete games imported via this account
            await self.db.execute(
                delete(Game).where(
                    Game.user_id == user_id,
                    Game.source_name == f"{account.platform}:{account.username}",
                )
            )
        else:
            # Detach games from account (set account_id to null)
            await self.db.execute(
                update(IntegrationGame)
                .where(IntegrationGame.account_id == account_id)
                .values(account_id=None)
            )

        await self.db.delete(account)
        await self.db.commit()
        return True

    async def sync_account(
        self,
        account_id: uuid.UUID,
        user_id: uuid.UUID,
        max_games: int = 100,
        since: datetime | None = None,
        until: datetime | None = None,
        time_class: str | None = None,
        rated: bool | None = None,
    ) -> IntegrationAccount:
        """Sync games from a connected platform account."""
        account = await self.get_account(account_id, user_id)
        if not account:
            raise ValueError("Account not found")

        if account.sync_status == SyncStatus.SYNCING:
            raise ValueError("Sync already in progress")

        if since is None:
            since = account.last_synced_at

        if until and since and until <= since:
            raise ValueError("until must be after since")

        account.sync_status = SyncStatus.SYNCING
        account.sync_error_code = None
        await self.db.flush()

        client = self._get_client(str(account.platform))
        games_imported = 0
        games_fetched = 0
        duplicates = 0
        skipped_invalid = 0
        skipped_variant = 0

        try:
            async for game in client.iter_games(
                account.username,
                since=since,
                until=until,
                max_games=500,
                time_class=None,
                rated=None,
            ):
                existing = await self.db.execute(
                    select(IntegrationGame.id).where(
                        IntegrationGame.account_id == account_id,
                        IntegrationGame.platform_game_id == game.platform_game_id,
                    )
                )
                if existing.scalar_one_or_none() is not None:
                    duplicates += 1
                    continue

                if not game.rated:
                    skipped_variant += 1
                    continue

                if not game.pgn:
                    skipped_invalid += 1
                    continue

                game_service = GameService(self.db)
                try:
                    game_obj, _moves = await game_service.upload_game(
                        user_id=str(user_id),
                        file_data=game.pgn.encode("utf-8"),
                        user_color="unknown",
                    )
                    # Integration-sourced games stay source_type=upload; identity
                    # lives in source_name/source_url (SourceType has no integrations).
                    game_obj.source_name = f"{account.platform}:{account.username}"
                    game_obj.source_url = game.url
                    game_obj.user_color = UserColor.UNKNOWN
                except Exception:
                    skipped_invalid += 1
                    continue

                insert_stmt = pg_insert(IntegrationGame).values(
                    account_id=account_id,
                    game_id=game_obj.id,
                    platform_game_id=game.platform_game_id,
                    url=game.url,
                    time_control=game.time_control,
                    time_class=IGTimeClass(game.time_class),
                    rated=game.rated,
                    result=IGResult(game.result),
                    colour=IGColour(game.colour),
                    opponent_name=game.opponent_name,
                    opponent_rating=game.opponent_rating,
                    played_at=game.played_at,
                    opening=game.opening,
                    eco=game.eco,
                    termination=game.termination,
                )
                # DB unique (account_id, platform_game_id) / game_id is authoritative;
                # concurrent re-sync must not raise — count as duplicate instead.
                result = await self.db.execute(
                    insert_stmt.on_conflict_do_nothing(
                        index_elements=["account_id", "platform_game_id"]
                    )
                )
                if getattr(result, "rowcount", 0) == 0:
                    duplicates += 1
                    continue

                games_imported += 1
                games_fetched += 1

            account.sync_status = SyncStatus.COMPLETED
            account.sync_error_code = None
            account.imported_count += games_imported
            account.last_synced_at = datetime.now(UTC)
            await self.db.commit()

            await audit_log(
                self.db,
                user_id=user_id,
                event_type="account_synced",
                entity_type="integration_account",
                entity_id=account_id,
                metadata={
                    "platform": str(account.platform),
                    "games_imported": games_imported,
                    "games_fetched": games_fetched,
                    "duplicates": duplicates,
                    "skipped_invalid": skipped_invalid,
                    "skipped_variant": skipped_variant,
                },
            )

        except UserNotFound:
            account.sync_status = SyncStatus.FAILED
            account.sync_error_code = SyncErrorCode.USER_NOT_FOUND
            await self.db.commit()
            raise
        except RateLimited:
            account.sync_status = SyncStatus.FAILED
            account.sync_error_code = SyncErrorCode.RATE_LIMITED
            await self.db.commit()
            raise
        except PlatformUnavailable:
            account.sync_status = SyncStatus.FAILED
            account.sync_error_code = SyncErrorCode.PLATFORM_UNAVAILABLE
            await self.db.commit()
            raise
        except Exception:
            account.sync_status = SyncStatus.FAILED
            account.sync_error_code = SyncErrorCode.INTERNAL
            await self.db.commit()
            raise

        return account

    async def list_games(
        self,
        account_id: uuid.UUID,
        user_id: uuid.UUID,
        page: int = 1,
        page_size: int = 20,
        time_class: str | None = None,
        result: str | None = None,
        colour: str | None = None,
        rated: bool | None = None,
        since: datetime | None = None,
        until: datetime | None = None,
        sort: str = "played_at_desc",
    ) -> tuple[list[IntegrationGame], int]:
        """List games from a connected platform account."""
        account = await self.get_account(account_id, user_id)
        if not account:
            raise ValueError("Account not found")

        query = select(IntegrationGame).where(IntegrationGame.account_id == account_id)

        if time_class:
            query = query.where(IntegrationGame.time_class == time_class)
        if result:
            query = query.where(IntegrationGame.result == result)
        if colour:
            query = query.where(IntegrationGame.colour == colour)
        if rated is not None:
            query = query.where(IntegrationGame.rated == rated)
        if since:
            query = query.where(IntegrationGame.played_at >= since)
        if until:
            query = query.where(IntegrationGame.played_at <= until)

        if sort == "played_at_asc":
            query = query.order_by(IntegrationGame.played_at.asc())
        else:
            query = query.order_by(IntegrationGame.played_at.desc())

        count_result = await self.db.execute(
            select(func.count()).select_from(query.subquery())
        )
        total = int(count_result.scalar() or 0)

        page_query = query.offset((page - 1) * page_size).limit(page_size)
        rows = await self.db.execute(page_query)
        games = list(rows.scalars().all())

        return games, total
