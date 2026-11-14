import { Chess } from "chess.js";

export class MockPgnError extends Error {
  constructor(readonly code: string, message: string, readonly status = 422) { super(message); }
}

export function validateMockPgn(input: string): string {
  const pgn = input.replace(/^\uFEFF/, "");
  const results = pgn.match(/(?:1-0|0-1|1\/2-1\/2|\*)\s*(?=$|\[)/gm) ?? [];
  if (results.length > 1 || /^\s*\[Event\b/gm.test(pgn) && (pgn.match(/^\s*\[Event\b/gm) ?? []).length > 1) throw new MockPgnError("MULTIPLE_GAMES", "Upload exactly one PGN game.");
  if (/^\s*\[Variant\s+/im.test(pgn)) throw new MockPgnError("UNSUPPORTED_VARIANT", "Only standard chess PGN is supported.");
  try {
    const game = new Chess();
    game.loadPgn(pgn);
    if (game.history().length === 0) throw new MockPgnError("ZERO_MOVE_GAME", "PGN must contain at least one move.");
  } catch (error) {
    if (error instanceof MockPgnError) throw error;
    throw new MockPgnError("INVALID_PGN", "PGN is malformed or contains an illegal move.");
  }
  return pgn;
}
