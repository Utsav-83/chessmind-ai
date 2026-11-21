import re
from dataclasses import dataclass
from io import StringIO

from chess import Board, Move
from chess.pgn import read_game

from app.core.exceptions import ChessMindException, ErrorCodes

MAX_PGN_BYTES = 256 * 1024  # 256 KB


class PgnValidationError(ChessMindException):
    def __init__(self, code: str, message: str, status: int = 422):
        super().__init__(code, message, status)


@dataclass
class ParsedMove:
    ply: int
    san: str
    uci: str
    fen_before: str
    fen_after: str


@dataclass
class GameMetadata:
    players: dict
    event: str | None
    played_at: str | None
    round: str | None
    result: str | None


def assert_pgn_size(size: int) -> None:
    if size > MAX_PGN_BYTES:
        raise PgnValidationError(
            ErrorCodes.FILE_TOO_LARGE,
            "PGN files must be 256 KB or smaller.",
            413
        )


def decode_utf8(data: bytes) -> str:
    try:
        return data.decode("utf-8")
    except UnicodeDecodeError as e:
        raise PgnValidationError(ErrorCodes.INVALID_ENCODING, "PGN must be UTF-8.") from e


def strip_bom(text: str) -> str:
    return text.lstrip("\ufeff")


def assert_single_game(pgn: str) -> None:
    # Check for multiple game results
    results = re.findall(r"(?:1-0|0-1|1/2-1/2|\*)\s*(?=$|\[)", pgn, re.MULTILINE)
    # Check for multiple Event headers (start of game)
    events = re.findall(r"^\s*\[Event\b", pgn, re.MULTILINE | re.IGNORECASE)

    if len(results) > 1 or len(events) > 1:
        raise PgnValidationError(ErrorCodes.MULTIPLE_GAMES, "Upload exactly one PGN game.")


def assert_standard_chess(pgn: str) -> None:
    if re.search(r"^\s*\[Variant\s+", pgn, re.IGNORECASE | re.MULTILINE):
        raise PgnValidationError(
            ErrorCodes.UNSUPPORTED_VARIANT, "Only standard chess PGN is supported."
        )


def header_value(pgn: str, key: str) -> str | None:
    pattern = rf"^\s*\[{re.escape(key)}\s+\"([^\"]*)\"\]"
    match = re.search(pattern, pgn, re.IGNORECASE | re.MULTILINE)
    return match.group(1) if match else None


def parse_date(date_str: str) -> str | None:
    """Parse PGN date string. Returns YYYY-MM-DD or None if invalid."""
    if not date_str:
        return None
    # Handle partial dates like 1858.??.?? or 2023.01.??
    if re.match(r"^\d{4}\.\d{2}\.\d{2}$", date_str):
        return date_str.replace(".", "-")
    return None


def extract_moves(pgn_text: str) -> list[ParsedMove]:
    """Parse PGN and extract moves with FENs. Raises PgnValidationError on any error."""
    pgn_text = strip_bom(pgn_text)

    assert_single_game(pgn_text)
    assert_standard_chess(pgn_text)

    # Parse with python-chess
    try:
        game = read_game(StringIO(pgn_text))
    except Exception as e:
        raise PgnValidationError(ErrorCodes.INVALID_PGN, f"Failed to parse PGN: {e}") from e
    if game is None:
        raise PgnValidationError(ErrorCodes.INVALID_PGN, "Failed to parse PGN.")

    # Check for zero moves
    try:
        mainline_moves = list(game.mainline_moves())
    except Exception as e:
        raise PgnValidationError(ErrorCodes.INVALID_PGN, f"Failed to parse moves: {e}") from e
    if not mainline_moves:
        raise PgnValidationError(ErrorCodes.ZERO_MOVE_GAME, "PGN must contain at least one move.")

    # Verify that all moves in the movetext were parsed
    # Count moves in movetext (rough approximation)
    import re
    movetext = re.sub(r'^\s*\[[^\]]*\]\s*', ' ', pgn_text, flags=re.MULTILINE)
    movetext = re.sub(r'\s+', ' ', movetext).strip()
    # Count move numbers (e.g., "1.", "2.", etc.)
    move_numbers = re.findall(r'\d+\.', movetext)
    _ = len(move_numbers) * 2  # approximate (unused)
    # For simplicity, just check if we parsed at least some moves
    # A more sophisticated check would compare exact move count
    if len(mainline_moves) == 0:
        raise PgnValidationError(ErrorCodes.ZERO_MOVE_GAME, "PGN must contain at least one move.")

    # Handle FEN/SetUp start position
    fen = header_value(pgn_text, "FEN")
    board = Board(fen) if fen else Board()

    moves = []
    ply = 1

    for move in game.mainline_moves():
        if not isinstance(move, Move):
            raise PgnValidationError(ErrorCodes.INVALID_PGN, f"Invalid move at ply {ply}.")

        fen_before = board.fen()
        uci = move.uci()
        # Debug: print what we're seeing
        legal_ucis = [lm.uci() for lm in board.legal_moves]
        legal = any(legal_move.uci() == uci for legal_move in board.legal_moves)
        if not legal:
            raise PgnValidationError(
                ErrorCodes.INVALID_PGN, f"Illegal move at ply {ply}: {uci} not in {legal_ucis}"
            )

        # Generate SAN before making the move
        san = board.san(move)
        try:
            board.push(move)
        except Exception as e:
            raise PgnValidationError(ErrorCodes.INVALID_PGN, f"Illegal move at ply {ply}.") from e

        fen_after = board.fen()

        moves.append(ParsedMove(
            ply=ply,
            san=san,
            uci=uci,
            fen_before=fen_before,
            fen_after=fen_after,
        ))
        ply += 1

    if not moves:
        raise PgnValidationError(ErrorCodes.ZERO_MOVE_GAME, "PGN must contain at least one move.")

    # python-chess silently drops SANs it cannot parse (appending to
    # game.errors). The frontend mock and the contract require rejecting such
    # uploads with INVALID_PGN instead of storing a truncated game.
    if game.errors:
        ply = len(moves) + 1
        fen_match = re.search(r" in (\S+ \S+ \S+ \S+ \S+ \S+)", str(game.errors[0]))
        if fen_match:
            bad_fen = fen_match.group(1)
            for parsed in moves:
                if parsed.fen_after == bad_fen:
                    ply = parsed.ply + 1
                    break
        raise PgnValidationError(ErrorCodes.INVALID_PGN, f"Illegal move at ply {ply}.")

    return moves


def extract_metadata(pgn_text: str) -> GameMetadata:
    pgn_text = strip_bom(pgn_text)

    white = header_value(pgn_text, "White")
    black = header_value(pgn_text, "Black")
    date = header_value(pgn_text, "Date")
    played_at = parse_date(date) if date else None

    return GameMetadata(
        players={"white": white or "White", "black": black or "Black"},
        event=header_value(pgn_text, "Event"),
        played_at=played_at,
        round=header_value(pgn_text, "Round"),
        result=header_value(pgn_text, "Result"),
    )


def normalize_pgn(pgn_text: str) -> str:
    """Normalize PGN for storage while preserving original byte-for-byte content."""
    # We store the original PGN text as-is (after BOM stripping)
    return strip_bom(pgn_text)


def verify_fen_sequence(moves: list[ParsedMove]) -> None:
    """Verify that the FEN sequence is consistent by replaying moves."""
    if not moves:
        return

    board = Board()
    # Check if first move has a custom starting FEN
    if moves[0].fen_before != Board().fen():
        board.set_fen(moves[0].fen_before)

    for _i, move in enumerate(moves):
        expected_fen_before = board.fen()
        if move.fen_before != expected_fen_before:
            raise PgnValidationError(
                ErrorCodes.INVALID_PGN,
                f"FEN mismatch at ply {move.ply}: expected "
                f"{expected_fen_before}, got {move.fen_before}",
            )

        # Find and make the move
        try:
            uci_move = Move.from_uci(move.uci)
            if uci_move not in board.legal_moves:
                raise PgnValidationError(
                ErrorCodes.INVALID_PGN,
                f"Illegal move {move.uci} at ply {move.ply}",
            )
            board.push(uci_move)
        except ValueError as e:
            raise PgnValidationError(
                ErrorCodes.INVALID_PGN,
                f"Invalid UCI move {move.uci} at ply {move.ply}",
            ) from e

        if board.fen() != move.fen_after:
            raise PgnValidationError(
                ErrorCodes.INVALID_PGN,
                f"FEN after mismatch at ply {move.ply}: "
                f"expected {board.fen()}, got {move.fen_after}",
            )
