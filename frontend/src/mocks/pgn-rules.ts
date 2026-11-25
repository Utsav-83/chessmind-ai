import { Chess } from "chess.js";
import type { components } from "../api/schema";

export class MockPgnError extends Error {
  constructor(readonly code: string, message: string, readonly status = 422) { super(message); }
}

export const MAX_PGN_BYTES = 256 * 1024;

type Move = components["schemas"]["Move"];

export function assertPgnSize(bytes: number): void {
  if (bytes > MAX_PGN_BYTES) throw new MockPgnError("FILE_TOO_LARGE", "PGN files must be 256 KB or smaller.", 413);
}

export function decodeUtf8(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new MockPgnError("INVALID_ENCODING", "PGN must be UTF-8.");
  }
}

function stripBom(input: string): string {
  return input.replace(/^\uFEFF/, "");
}

function assertSingleGame(pgn: string): void {
  const results = pgn.match(/(?:1-0|0-1|1\/2-1\/2|\*)\s*(?=$|\[)/gm) ?? [];
  const events = pgn.match(/^\s*\[Event\b/gm) ?? [];
  if (results.length > 1 || events.length > 1) {
    throw new MockPgnError("MULTIPLE_GAMES", "Upload exactly one PGN game.");
  }
}

function assertStandardChess(pgn: string): void {
  if (/^\s*\[Variant\s+/im.test(pgn)) {
    throw new MockPgnError("UNSUPPORTED_VARIANT", "Only standard chess PGN is supported.");
  }
}

function headerValue(pgn: string, key: string): string | null {
  const match = pgn.match(new RegExp(`^\\[${key}\\s+"([^"]*)"\\]`, "im"));
  return match ? match[1] : null;
}

function tokenizeMovetext(pgn: string): string[] {
  let body = pgn.replace(/^\s*\[[^\]]*\]\s*/gm, " ");
  body = body.replace(/\{[^}]*\}/g, " ");
  body = body.replace(/;[^\n]*/g, " ");
  body = body.replace(/\$\d+/g, " ");
  body = body.replace(/(1-0|0-1|1\/2-1\/2|\*)/g, " ");
  body = body.replace(/\d+\s*\.+/g, " ");
  body = body.replace(/\.\.\./g, " ");
  while (/\([^()]*\)/.test(body)) body = body.replace(/\([^()]*\)/g, " ");
  return body.split(/\s+/).filter(Boolean);
}

export function extractMoves(input: string): Move[] {
  const pgn = stripBom(input);
  assertSingleGame(pgn);
  assertStandardChess(pgn);
  const fen = headerValue(pgn, "FEN");
  const chess = fen ? new Chess(fen) : new Chess();
  const tokens = tokenizeMovetext(pgn);
  if (tokens.length === 0) throw new MockPgnError("ZERO_MOVE_GAME", "PGN must contain at least one move.");
  const moves: Move[] = [];
  let ply = 1;
  for (const token of tokens) {
    try {
      const move = chess.move(token);
      moves.push({
        ply,
        san: move.san,
        uci: move.from + move.to + (move.promotion ?? ""),
        fen_before: move.before,
        fen_after: move.after,
      });
      ply += 1;
    } catch {
      throw new MockPgnError("INVALID_PGN", `Illegal move at ply ${ply}.`);
    }
  }
  return moves;
}

export function validateMockPgn(input: string): string {
  extractMoves(input);
  return input;
}

export function gameMetadata(input: string): {
  players: Record<string, string>;
  event: string | null;
  played_at: string | null;
  round: string | null;
  result: string | null;
} {
  const pgn = stripBom(input);
  const white = headerValue(pgn, "White");
  const black = headerValue(pgn, "Black");
  const date = headerValue(pgn, "Date");
  const playedAt = date && /^\d{4}\.\d{2}\.\d{2}$/.test(date) ? date.replace(/\./g, "-") : null;
  return {
    players: { white: white || "White", black: black || "Black" },
    event: headerValue(pgn, "Event"),
    played_at: playedAt,
    round: headerValue(pgn, "Round"),
    result: headerValue(pgn, "Result"),
  };
}

export class MockIntegrationError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 422,
    readonly headers?: Record<string, string>,
  ) {
    super(message);
  }
}

export function assertUsernameValid(username: string): void {
  if (!/^[A-Za-z0-9_-]{2,30}$/.test(username)) {
    throw new MockIntegrationError("INVALID_USERNAME", "Username must be 2-30 characters, alphanumeric, underscore or hyphen only.", 422);
  }
}
