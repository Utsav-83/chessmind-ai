"""Deterministic historical game search and import orchestration."""

from __future__ import annotations

import re
import unicodedata
from datetime import date
from difflib import SequenceMatcher
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ChessMindException, ErrorCodes
from app.models.game import Game, SourceType
from app.models.historical_candidate import HistoricalCandidate
from app.schemas.game import MoveResponse
from app.services.analysis import AnalysisService
from app.services.game import GameService
from app.services.historical.adapters import SearchFilters, SourceAdapter
from app.services.job_queue import JobQueue

NAME_MATCH_THRESHOLD = 0.85


def normalize_player_name(name: str) -> str:
    """Normalize accents, punctuation, whitespace, and ``Last, First`` names."""
    value = unicodedata.normalize("NFKD", name).casefold()
    value = "".join(character for character in value if not unicodedata.combining(character))
    if "," in value:
        last, first = value.split(",", maxsplit=1)
        value = f"{first} {last}"
    return " ".join(re.findall(r"[^\W_]+", value, flags=re.UNICODE))


def _name_matches(requested: str, candidate: str) -> bool:
    left = normalize_player_name(requested)
    right = normalize_player_name(candidate)
    return (
        bool(left and right)
        and SequenceMatcher(None, left, right).ratio() >= NAME_MATCH_THRESHOLD
    )


class HistoricalService:
    def __init__(self, session: AsyncSession, adapter: SourceAdapter) -> None:
        self.session = session
        self.adapter = adapter

    async def search(self, filters: SearchFilters) -> list[HistoricalCandidate]:
        candidates = await self.adapter.search(filters)
        matches = [
            candidate
            for candidate in candidates
            if _name_matches(filters.white, candidate.white)
            and _name_matches(filters.black, candidate.black)
        ]
        if filters.color == "white":
            matches = [
                candidate
                for candidate in matches
                if _name_matches(filters.white, candidate.white)
            ]
        elif filters.color == "black":
            matches = [
                candidate
                for candidate in matches
                if _name_matches(filters.black, candidate.black)
            ]
        return sorted(
            matches,
            key=lambda candidate: (candidate.played_at or date.min, str(candidate.id)),
            reverse=True,
        )

    async def import_candidate(
        self, candidate_id: UUID, user_id: UUID
    ) -> tuple[Game, list[MoveResponse]]:
        result = await self.session.execute(
            select(HistoricalCandidate).where(HistoricalCandidate.id == candidate_id)
        )
        candidate = result.scalar_one_or_none()
        if candidate is None:
            raise ChessMindException(ErrorCodes.NOT_FOUND, "Historical candidate not found.", 404)

        retrieved = await self.adapter.get_pgn(candidate)
        game_service = GameService(self.session)
        game, moves = await game_service.upload_game(
            str(user_id), retrieved.pgn.encode("utf-8"), "unknown", commit=False
        )
        game.source_type = SourceType.HISTORICAL
        game.source_name = retrieved.source_name
        game.source_url = retrieved.source_url

        analysis = AnalysisService(self.session, JobQueue(self.session))
        await analysis.start_analysis(game.id, user_id)
        return game, moves
