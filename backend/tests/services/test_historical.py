from __future__ import annotations

from datetime import date
from pathlib import Path
from types import SimpleNamespace
from uuid import UUID

import pytest

from app.core.exceptions import ErrorCodes
from app.models.historical_candidate import HistoricalCandidate
from app.services.historical.adapters import (
    LOCAL_SOURCE_NAME,
    LocalDatasetAdapter,
    OnlineAdapter,
    SearchFilters,
    SourceUnavailableError,
)
from app.services.historical.resolver import (
    NAME_MATCH_THRESHOLD,
    HistoricalService,
    normalize_player_name,
)

_PGN = '''[Event "Test Open"]
[Date "2024.05.03"]
[Round "2"]
[White "Ana García"]
[Black "Boris Ivanov"]
[Result "1-0"]

1. e4 e5 1-0
'''
class _Scalars:
    def __init__(self, values):
        self.values = values

    def all(self):
        return list(self.values)


class _Result:
    def __init__(self, values):
        self.values = values

    def scalars(self):
        return _Scalars(self.values)


class _MemorySession:
    def __init__(self):
        self.rows: list[HistoricalCandidate] = []
        self.added: list[HistoricalCandidate] = []

    async def execute(self, _statement):
        return _Result(self.rows)

    def add(self, row):
        self.added.append(row)

    async def delete(self, row):
        self.rows.remove(row)

    async def flush(self):
        self.rows.extend(self.added)
        self.added.clear()


class _CandidatesAdapter:
    def __init__(self, candidates):
        self.candidates = candidates

    async def search(self, filters):
        return [
            candidate
            for candidate in self.candidates
            if LocalDatasetAdapter._matches_filters(candidate, filters)
        ]

    async def get_pgn(self, _candidate):
        raise AssertionError("not needed for search tests")


def _candidate(white: str, black: str, event: str, day: date, identifier: int):
    return SimpleNamespace(
        id=UUID(int=identifier),
        white=white,
        black=black,
        event=event,
        played_at=day,
    )


def test_fr09_player_name_normalization_handles_accents_and_last_first_names():
    assert normalize_player_name("García, Ana") == normalize_player_name("ANA Garcia")
    assert normalize_player_name("  Boris   IVANOV ") == "boris ivanov"
    assert NAME_MATCH_THRESHOLD == 0.85


@pytest.mark.asyncio
async def test_fr09_fr10_resolver_returns_all_ambiguous_candidates_and_filters():
    candidates = [
        _candidate("Ana García", "Boris Ivanov", "Spring Open", date(2024, 5, 3), 1),
        _candidate("Ana Garcia", "Boris Ivanov", "City Open", date(2023, 5, 3), 2),
        _candidate("Ana García", "Other Player", "Spring Open", date(2024, 5, 3), 3),
    ]
    service = HistoricalService(_MemorySession(), _CandidatesAdapter(candidates))
    filters = SearchFilters(white="García, Ana", black="Boris Ivanov")

    found = await service.search(filters)

    assert [candidate.id for candidate in found] == [UUID(int=1), UUID(int=2)]
    fuzzy = await service.search(
        SearchFilters(white="Ana Garci", black="Boris Ivanov")
    )
    assert [candidate.id for candidate in fuzzy] == [UUID(int=1), UUID(int=2)]
    filtered = await service.search(
        SearchFilters(white="Ana Garcia", black="Boris Ivanov", event="City Open")
    )
    assert [candidate.id for candidate in filtered] == [UUID(int=2)]
    no_match = await service.search(SearchFilters(white="Nobody", black="Boris Ivanov"))
    assert no_match == []


@pytest.mark.asyncio
async def test_fr09_local_adapter_indexes_valid_pgn_and_reads_attribution(tmp_path: Path):
    pgn_path = tmp_path / "archive" / "round-2.pgn"
    pgn_path.parent.mkdir()
    pgn_path.write_bytes(_PGN.encode("utf-8"))
    session = _MemorySession()
    adapter = LocalDatasetAdapter(session, tmp_path)

    matches = await adapter.search(SearchFilters(white="Ana", black="Boris"))

    assert len(matches) == 1
    candidate = matches[0]
    assert candidate.source_name == LOCAL_SOURCE_NAME
    assert candidate.source_ref == "archive/round-2.pgn"
    assert candidate.white == "Ana García"
    assert candidate.played_at == date(2024, 5, 3)
    retrieved = await adapter.get_pgn(candidate)
    assert retrieved.pgn == _PGN
    assert retrieved.source_url == "local-dataset://archive/round-2.pgn"


@pytest.mark.asyncio
async def test_fr09_local_adapter_reports_missing_dataset_and_rejects_traversal(tmp_path: Path):
    session = _MemorySession()
    adapter = LocalDatasetAdapter(session, tmp_path / "missing")
    with pytest.raises(SourceUnavailableError) as missing:
        await adapter.search(SearchFilters(white="A", black="B"))
    assert missing.value.code == ErrorCodes.SOURCE_UNAVAILABLE
    assert missing.value.status_code == 503

    traversal = HistoricalCandidate(
        source_name=LOCAL_SOURCE_NAME,
        source_ref="../outside.pgn",
        pgn_ref="../outside.pgn",
        white="A",
        black="B",
    )
    with pytest.raises(SourceUnavailableError):
        await LocalDatasetAdapter(session, tmp_path).get_pgn(traversal)


@pytest.mark.asyncio
async def test_fr09_online_adapter_stays_disabled_without_network():
    adapter = OnlineAdapter()
    with pytest.raises(SourceUnavailableError) as unavailable:
        await adapter.search(SearchFilters(white="A", black="B"))
    assert unavailable.value.code == ErrorCodes.SOURCE_UNAVAILABLE
    assert unavailable.value.status_code == 503


@pytest.mark.asyncio
async def test_fr11_import_validates_metadata_and_queues_analysis(monkeypatch):
    from app.services.historical import resolver

    candidate_id = UUID(int=15)
    owner_id = UUID(int=16)
    candidate = SimpleNamespace(id=candidate_id)
    game = SimpleNamespace(id=UUID(int=17), source_type=None, source_name=None, source_url=None)
    moves = []

    class _Session:
        async def execute(self, _statement):
            return SimpleNamespace(scalar_one_or_none=lambda: candidate)

    class _Adapter:
        async def search(self, _filters):
            return []

        async def get_pgn(self, _candidate):
            return SimpleNamespace(
                pgn=_PGN,
                source_name=LOCAL_SOURCE_NAME,
                source_ref="archive/test.pgn",
                source_url="local-dataset://archive/test.pgn",
            )

    class _GameService:
        def __init__(self, _session):
            pass

        async def upload_game(self, user_id, pgn, user_color, *, commit):
            assert user_id == str(owner_id)
            assert pgn == _PGN.encode("utf-8")
            assert user_color == "unknown"
            assert commit is False
            return game, moves

    class _AnalysisService:
        def __init__(self, _session, _queue):
            pass

        async def start_analysis(self, game_id, user_id):
            assert game_id == game.id
            assert user_id == owner_id

    monkeypatch.setattr(resolver, "GameService", _GameService)
    monkeypatch.setattr(resolver, "AnalysisService", _AnalysisService)
    service = HistoricalService(_Session(), _Adapter())

    imported, imported_moves = await service.import_candidate(candidate_id, owner_id)

    assert imported is game
    assert imported_moves is moves
    assert game.source_type.value == "historical"
    assert game.source_name == LOCAL_SOURCE_NAME
    assert game.source_url == "local-dataset://archive/test.pgn"
