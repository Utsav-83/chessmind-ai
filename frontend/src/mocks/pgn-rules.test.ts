import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { puzzle } from "./fixtures";
import { MockPgnError, assertPgnSize, decodeUtf8, extractMoves, validateMockPgn } from "./pgn-rules";

describe("FR-02 mock PGN validation follows D6", () => {
  it("strips a UTF-8 BOM for parsing and stores the original text byte-for-byte", () => {
    const original = "\uFEFF[Event \"Fixture\"]\n1. e4 e5 2. Nf3 Nc6 1-0";
    expect(validateMockPgn(original)).toBe(original);
    expect(validateMockPgn(original)).toContain("1. e4");
  });
  it("rejects multiple games with MULTIPLE_GAMES", () => {
    try {
      validateMockPgn("[Event \"A\"]\n1. e4 1-0\n[Event \"B\"]\n1. d4 0-1");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(MockPgnError);
      expect((error as MockPgnError).code).toBe("MULTIPLE_GAMES");
      expect((error as MockPgnError).status).toBe(422);
    }
  });
  it("rejects variants and games without moves", () => {
    expect(() => validateMockPgn("[Variant \"Chess960\"]\n1. e4 1-0")).toThrowError(/standard chess/);
    expect(() => validateMockPgn("[Event \"Empty\"]\n1-0")).toThrowError(/at least one move/);
  });
  it("rejects an illegal move and names the ply", () => {
    try {
      validateMockPgn("1. e4 e5 2. Ke3");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(MockPgnError);
      expect((error as MockPgnError).message).toMatch(/ply 3/);
      expect((error as MockPgnError).code).toBe("INVALID_PGN");
    }
  });
  it("accepts a FEN/SetUp start position", () => {
    const pgn = "[Event \"Fen start\"]\n[FEN \"rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1\"]\n[SetUp \"1\"]\n1... Nc6 2. Nf3 *";
    const moves = extractMoves(pgn);
    expect(moves).toHaveLength(2);
    expect(moves[0].san).toBe("Nc6");
    expect(moves[0].ply).toBe(1);
  });
  it("rejects oversize files with FILE_TOO_LARGE", () => {
    try {
      assertPgnSize(256 * 1024 + 1);
      expect.unreachable();
    } catch (error) {
      expect((error as MockPgnError).code).toBe("FILE_TOO_LARGE");
      expect((error as MockPgnError).status).toBe(413);
    }
    expect(() => assertPgnSize(256 * 1024)).not.toThrow();
  });
  it("rejects non-UTF-8 bytes with INVALID_ENCODING", () => {
    try {
      decodeUtf8(new Uint8Array([0xff, 0xfe, 0x41]).buffer);
      expect.unreachable();
    } catch (error) {
      expect((error as MockPgnError).code).toBe("INVALID_ENCODING");
    }
  });
  it("returns ply, san, uci, fen_before and fen_after for every move", () => {
    const moves = extractMoves("1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0");
    expect(moves).toHaveLength(7);
    expect(moves[6]).toMatchObject({ ply: 7, san: "Qxf7#" });
    expect(moves[6].uci).toBe("h5f7");
    const board = new Chess();
    board.loadPgn("1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0");
    expect(moves[6].fen_after).toBe(board.fen());
    expect(moves[0].fen_before).toBe(new Chess().fen());
  });
  it("FR-12 mock puzzle solution is a legal winning capture", () => {
    const board = new Chess(puzzle.fen);
    const move = board.move({ from: "a6", to: "b6" });
    expect(move.captured).toBe("q");
    expect(puzzle.difficulty).toBe("easy");
  });
});
