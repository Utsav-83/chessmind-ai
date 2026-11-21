from pathlib import Path

import pytest
from httpx import AsyncClient

from app.models.user import User
from app.services.game import GameService
from app.services.pgn import (
    PgnValidationError,
    extract_metadata,
    extract_moves,
    verify_fen_sequence,
)

FIXTURES_DIR = Path(__file__).parent / "fixtures"


def read_fixture(name: str) -> bytes:
    return (FIXTURES_DIR / name).read_bytes()


class TestPGNValidation:
    """Unit tests for PGN validation service."""

    def test_valid_mate_pgn(self):
        """Test valid mate PGN parses correctly."""
        pgn = read_fixture("valid_mate.pgn").decode()
        moves = extract_moves(pgn)
        assert len(moves) == 7  # 4 moves = 7 plies
        assert moves[0].san == "e4"
        assert moves[1].san == "e5"
        assert moves[6].san == "Qxf7#"

    def test_valid_foolmate_pgn(self):
        """Test valid fool's mate PGN parses correctly."""
        pgn = read_fixture("valid_foolmate.pgn").decode()
        moves = extract_moves(pgn)
        assert len(moves) == 4  # 2 moves = 4 plies
        assert moves[0].san == "f3"
        assert moves[3].san == "Qh4#"

    def test_fen_setup_pgn(self):
        """Test FEN/SetUp PGN is accepted."""
        pgn = read_fixture("fen_setup.pgn").decode()
        moves = extract_moves(pgn)
        assert len(moves) == 4  # 2 moves = 4 plies (1... e5, 2. Nf3, 2... Nc6, 3. Bb5)
        # First move should be black's move from the FEN position
        assert moves[0].ply == 1
        assert moves[0].san == "e5"
        assert moves[0].fen_before.endswith(" b KQkq - 0 1")

    def test_partial_date_pgn(self):
        """Test partial date is handled correctly."""
        pgn = read_fixture("partial_date.pgn").decode()
        metadata = extract_metadata(pgn)
        assert metadata.played_at is None  # Partial date should be None

    def test_illegal_move_rejected(self):
        """Test that illegal moves are rejected with INVALID_PGN.

        python-chess drops the unparseable SAN; extract_moves must still fail
        the upload (matching the frontend mock, pgn-rules.ts).
        """
        pgn = read_fixture("illegal_move.pgn").decode()
        with pytest.raises(PgnValidationError) as exc_info:
            extract_moves(pgn)
        assert exc_info.value.code == "INVALID_PGN"
        assert "ply 3" in exc_info.value.message

    def test_two_games_rejected(self):
        """Test multiple games in one file is rejected."""
        pgn = read_fixture("two_games.pgn").decode()
        with pytest.raises(PgnValidationError) as exc_info:
            extract_moves(pgn)
        assert exc_info.value.code == "MULTIPLE_GAMES"

    def test_non_utf8_rejected(self):
        """Test non-UTF-8 file is rejected."""
        from app.services.pgn import decode_utf8
        # Create invalid UTF-8 sequence
        corrupted = b"\xff\xfe\x00\x00"
        with pytest.raises(PgnValidationError) as exc_info:
            decode_utf8(corrupted)
        assert exc_info.value.code == "INVALID_ENCODING"

    def test_oversized_rejected(self):
        """Test oversized file is rejected."""
        from app.services.pgn import assert_pgn_size
        with pytest.raises(PgnValidationError) as exc_info:
            assert_pgn_size(300 * 1024)
        assert exc_info.value.code == "FILE_TOO_LARGE"

    def test_variant_rejected(self):
        """Test variant chess is rejected."""
        pgn = read_fixture("variant.pgn").decode()
        with pytest.raises(PgnValidationError) as exc_info:
            extract_moves(pgn)
        assert exc_info.value.code == "UNSUPPORTED_VARIANT"

    def test_zero_moves_rejected(self):
        """Test zero-move game is rejected."""
        pgn = read_fixture("zero_moves.pgn").decode()
        with pytest.raises(PgnValidationError) as exc_info:
            extract_moves(pgn)
        assert exc_info.value.code == "ZERO_MOVE_GAME"

    def test_fen_sequence_verification(self):
        """Test FEN sequence verification passes for valid games."""
        pgn = read_fixture("valid_mate.pgn").decode()
        moves = extract_moves(pgn)
        # This should not raise
        verify_fen_sequence(moves)

    def test_metadata_extraction(self):
        """Test metadata extraction from PGN headers."""
        pgn = read_fixture("valid_mate.pgn").decode()
        metadata = extract_metadata(pgn)
        assert metadata.players == {"white": "Player1", "black": "Player2"}
        assert metadata.event == "Test Mate"
        assert metadata.played_at == "2023-01-01"
        assert metadata.round == "1"
        assert metadata.result == "1-0"


class TestGameService:
    """Integration tests for GameService."""

    @pytest.mark.asyncio
    async def test_upload_game(self, db_session):
        """Test uploading a valid game."""
        # Create a user first
        user = User(email="test@example.com", password_hash="hash", display_name="Test")
        db_session.add(user)
        await db_session.commit()

        game_service = GameService(db_session)
        pgn_data = read_fixture("valid_mate.pgn")

        game, moves = await game_service.upload_game(str(user.id), pgn_data)

        assert game.user_id == user.id
        assert game.source_type == "upload"
        assert game.players == {"white": "Player1", "black": "Player2"}
        assert game.event == "Test Mate"
        assert game.result == "1-0"
        assert len(moves) == 7

    @pytest.mark.asyncio
    async def test_upload_fen_setup(self, db_session):
        """Test uploading a FEN/SetUp game."""
        user = User(email="test2@example.com", password_hash="hash", display_name="Test2")
        db_session.add(user)
        await db_session.commit()

        game_service = GameService(db_session)
        pgn_data = read_fixture("fen_setup.pgn")

        game, moves = await game_service.upload_game(str(user.id), pgn_data)

        assert game.user_id == user.id
        assert len(moves) == 4  # fen_setup.pgn has 4 plies (see TestPGNValidation)

    @pytest.mark.asyncio
    async def test_upload_rejects_illegal_move(self, db_session):
        """Test illegal move is rejected."""
        user = User(email="test3@example.com", password_hash="hash", display_name="Test3")
        db_session.add(user)
        await db_session.commit()

        game_service = GameService(db_session)
        pgn_data = read_fixture("illegal_move.pgn")

        with pytest.raises(Exception) as exc_info:
            await game_service.upload_game(str(user.id), pgn_data)
        assert "ply 3" in str(exc_info.value)

    @pytest.mark.asyncio
    async def test_upload_rejects_two_games(self, db_session):
        """Test two games in one file is rejected."""
        user = User(email="test4@example.com", password_hash="hash", display_name="Test4")
        db_session.add(user)
        await db_session.commit()

        game_service = GameService(db_session)
        pgn_data = read_fixture("two_games.pgn")

        with pytest.raises(Exception) as exc_info:
            await game_service.upload_game(str(user.id), pgn_data)
        assert getattr(exc_info.value, "code", None) == "MULTIPLE_GAMES"

    @pytest.mark.asyncio
    async def test_get_game(self, db_session):
        """Test retrieving a game with moves."""
        user = User(email="test5@example.com", password_hash="hash", display_name="Test5")
        db_session.add(user)
        await db_session.commit()

        game_service = GameService(db_session)
        pgn_data = read_fixture("valid_mate.pgn")
        game, _ = await game_service.upload_game(str(user.id), pgn_data)

        # Retrieve the game
        result = await game_service.get_game(str(game.id), str(user.id))
        assert result is not None
        retrieved_game, moves = result
        assert retrieved_game.id == game.id
        assert len(moves) == 7
        assert moves[0].san == "e4"

    @pytest.mark.asyncio
    async def test_get_game_not_found(self, db_session):
        """Test retrieving non-existent game returns None."""
        user = User(email="test6@example.com", password_hash="hash", display_name="Test6")
        db_session.add(user)
        await db_session.commit()

        game_service = GameService(db_session)
        result = await game_service.get_game("00000000-0000-0000-0000-000000000000", str(user.id))
        assert result is None

    @pytest.mark.asyncio
    async def test_list_games(self, db_session):
        """Test listing games with pagination."""
        user = User(email="test7@example.com", password_hash="hash", display_name="Test7")
        db_session.add(user)
        await db_session.commit()

        game_service = GameService(db_session)
        pgn_data = read_fixture("valid_mate.pgn")

        # Upload 3 games
        for _ in range(3):
            await game_service.upload_game(str(user.id), pgn_data)

        # List first page
        games, total = await game_service.list_games(str(user.id), page=1, page_size=2)
        assert len(games) == 2
        assert total == 3

        # List second page
        games, total = await game_service.list_games(str(user.id), page=2, page_size=2)
        assert len(games) == 1
        assert total == 3

    @pytest.mark.asyncio
    async def test_cross_user_isolation(self, db_session):
        """Test user A cannot access user B's games."""
        user_a = User(email="usera@example.com", password_hash="hash", display_name="User A")
        user_b = User(email="userb@example.com", password_hash="hash", display_name="User B")
        db_session.add_all([user_a, user_b])
        await db_session.commit()

        game_service = GameService(db_session)
        pgn_data = read_fixture("valid_mate.pgn")
        game, _ = await game_service.upload_game(str(user_a.id), pgn_data)

        # User B tries to access User A's game
        result = await game_service.get_game(str(game.id), str(user_b.id))
        assert result is None


class TestContractValidation:
    """Contract tests that validate API responses against OpenAPI spec."""

    @pytest.mark.asyncio
    async def test_upload_game_contract(self, client: AsyncClient, auth_token: str):
        """Test POST /api/v1/games/upload matches contract."""
        pgn_data = read_fixture("valid_mate.pgn")
        files = {"file": ("mate.pgn", pgn_data, "application/x-chess-pgn")}
        response = await client.post(
            "/api/v1/games/upload",
            files=files,
            cookies={"chessmind_session": auth_token},
        )
        assert response.status_code == 201
        data = response.json()
        assert "id" in data
        assert "moves" in data
        assert len(data["moves"]) == 7

    @pytest.mark.asyncio
    async def test_upload_game_invalid_contract(self, client: AsyncClient, auth_token: str):
        """Test invalid PGN returns proper error envelope."""
        pgn_data = read_fixture("illegal_move.pgn")
        files = {"file": ("illegal.pgn", pgn_data, "application/x-chess-pgn")}
        response = await client.post(
            "/api/v1/games/upload",
            files=files,
            cookies={"chessmind_session": auth_token},
        )
        assert response.status_code == 422
        data = response.json()
        assert "error" in data
        assert data["error"]["code"] == "INVALID_PGN"

    @pytest.mark.asyncio
    async def test_list_games_contract(self, client: AsyncClient, auth_token: str):
        """Test GET /api/v1/games matches contract."""
        response = await client.get(
            "/api/v1/games",
            cookies={"chessmind_session": auth_token},
        )
        assert response.status_code == 200
        data = response.json()
        assert "items" in data
        assert "pagination" in data

    @pytest.mark.asyncio
    async def test_get_game_contract(
        self, client: AsyncClient, auth_token: str, uploaded_game_id: str
    ):
        """Test GET /api/v1/games/{id} matches contract."""
        response = await client.get(
            f"/api/v1/games/{uploaded_game_id}",
            cookies={"chessmind_session": auth_token},
        )
        assert response.status_code == 200
        data = response.json()
        assert "id" in data
        assert "moves" in data
        assert len(data["moves"]) == 7

    @pytest.mark.asyncio
    async def test_get_game_not_found_contract(self, client: AsyncClient, auth_token: str):
        """Test GET /api/v1/games/{id} returns 404 for non-existent game."""
        response = await client.get(
            "/api/v1/games/00000000-0000-0000-0000-000000000000",
            cookies={"chessmind_session": auth_token},
        )
        assert response.status_code == 404
        data = response.json()
        assert "error" in data
        assert data["error"]["code"] == "NOT_FOUND"
