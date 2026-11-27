"""Historical game source adapters. Online retrieval is intentionally disabled."""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import date
from pathlib import Path
from typing import Protocol

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ChessMindException, ErrorCodes
from app.models.historical_candidate import HistoricalCandidate
from app.services.pgn import (
    PgnValidationError,
    assert_pgn_size,
    decode_utf8,
    extract_metadata,
    extract_moves,
    header_value,
    strip_bom,
    verify_fen_sequence,
)

logger = logging.getLogger(__name__)
LOCAL_SOURCE_NAME = "local_dataset"


class SourceUnavailableError(ChessMindException):
    def __init__(self, message: str = "Historical game source is unavailable.") -> None:
        super().__init__(ErrorCodes.SOURCE_UNAVAILABLE, message, 503)


@dataclass(frozen=True)
class SearchFilters:
    white: str
    black: str
    event: str | None = None
    year: int | None = None
    played_at: date | None = None
    round: str | None = None
    result: str | None = None
    color: str | None = None


@dataclass(frozen=True)
class RetrievedGame:
    pgn: str
    source_name: str
    source_ref: str
    source_url: str


class SourceAdapter(Protocol):
    """Interface implemented by permitted historical-game sources."""

    async def search(self, filters: SearchFilters) -> list[HistoricalCandidate]: ...

    async def get_pgn(self, candidate: HistoricalCandidate) -> RetrievedGame: ...


class LocalDatasetAdapter:
    """Index and read PGNs from the configured, locally licensed dataset."""

    def __init__(self, session: AsyncSession, dataset_dir: str | Path) -> None:
        self.session = session
        self.dataset_dir = Path(dataset_dir).expanduser().resolve()

    async def search(self, filters: SearchFilters) -> list[HistoricalCandidate]:
        await self.index()
        result = await self.session.execute(
            select(HistoricalCandidate)
            .where(HistoricalCandidate.source_name == LOCAL_SOURCE_NAME)
            .order_by(
                HistoricalCandidate.played_at.desc().nullslast(),
                HistoricalCandidate.id,
            )
        )
        candidates = result.scalars().all()
        return [candidate for candidate in candidates if self._matches_filters(candidate, filters)]

    async def index(self) -> int:
        """Validate PGN files and synchronize their normalized candidate rows."""
        if not self.dataset_dir.is_dir():
            raise SourceUnavailableError("The configured local historical dataset is unavailable.")

        existing_result = await self.session.execute(
            select(HistoricalCandidate).where(
                HistoricalCandidate.source_name == LOCAL_SOURCE_NAME
            )
        )
        existing = {
            candidate.source_ref: candidate
            for candidate in existing_result.scalars().all()
        }
        valid_refs: set[str] = set()
        indexed_count = 0

        try:
            files = sorted(path for path in self.dataset_dir.rglob("*.pgn") if path.is_file())
            for path in files:
                relative_ref = path.relative_to(self.dataset_dir).as_posix()
                try:
                    candidate_data = self._candidate_data(path, relative_ref)
                except (OSError, PgnValidationError, ValueError) as error:
                    logger.warning(
                        "historical_dataset_pgn_skipped",
                        extra={"file": path.name, "reason": str(error)},
                    )
                    continue

                valid_refs.add(relative_ref)
                candidate = existing.get(relative_ref)
                if candidate is None:
                    self.session.add(HistoricalCandidate(**candidate_data))
                else:
                    for field, value in candidate_data.items():
                        setattr(candidate, field, value)
                indexed_count += 1

            # Remove rows for deleted or invalid files so search never advertises
            # a candidate whose PGN cannot be retrieved and validated.
            for source_ref, candidate in existing.items():
                if source_ref not in valid_refs:
                    await self.session.delete(candidate)
            await self.session.flush()
        except OSError as error:
            raise SourceUnavailableError(
                "The local historical dataset could not be read."
            ) from error

        return indexed_count

    async def get_pgn(self, candidate: HistoricalCandidate) -> RetrievedGame:
        if candidate.source_name != LOCAL_SOURCE_NAME:
            raise SourceUnavailableError("Candidate does not belong to the local dataset.")
        path = (self.dataset_dir / candidate.pgn_ref).resolve()
        if not path.is_relative_to(self.dataset_dir):
            raise SourceUnavailableError("Candidate PGN reference is invalid.")
        try:
            pgn = decode_utf8(path.read_bytes())
        except (OSError, UnicodeDecodeError) as error:
            raise SourceUnavailableError("The candidate PGN is no longer available.") from error

        return RetrievedGame(
            pgn=strip_bom(pgn),
            source_name=candidate.source_name,
            source_ref=candidate.source_ref,
            source_url=f"local-dataset://{candidate.source_ref}",
        )

    def _candidate_data(self, path: Path, source_ref: str) -> dict[str, object]:
        raw_pgn = path.read_bytes()
        assert_pgn_size(len(raw_pgn))
        pgn = strip_bom(decode_utf8(raw_pgn))
        moves = extract_moves(pgn)
        verify_fen_sequence(moves)
        metadata = extract_metadata(pgn)
        white = header_value(pgn, "White")
        black = header_value(pgn, "Black")
        if not white or not black:
            raise ValueError("PGN must name both players")

        return {
            "source_name": LOCAL_SOURCE_NAME,
            "source_ref": source_ref,
            "white": white,
            "black": black,
            "event": metadata.event,
            "played_at": date.fromisoformat(metadata.played_at)
            if metadata.played_at
            else None,
            "round": metadata.round,
            "result": metadata.result,
            "pgn_ref": source_ref,
        }

    @staticmethod
    def _matches_filters(
        candidate: HistoricalCandidate, filters: SearchFilters
    ) -> bool:
        if filters.event and (candidate.event or "").casefold() != filters.event.casefold():
            return False
        if filters.year and (
            candidate.played_at is None or candidate.played_at.year != filters.year
        ):
            return False
        if filters.played_at and candidate.played_at != filters.played_at:
            return False
        if filters.round and candidate.round != filters.round:
            return False
        if filters.result and candidate.result != filters.result:
            return False
        return True


class OnlineAdapter:
    """Disabled skeleton for an online source; no network calls are made."""

    async def search(self, filters: SearchFilters) -> list[HistoricalCandidate]:
        del filters
        raise SourceUnavailableError("Online historical sources are disabled.")

    async def get_pgn(self, candidate: HistoricalCandidate) -> RetrievedGame:
        del candidate
        raise SourceUnavailableError("Online historical sources are disabled.")
