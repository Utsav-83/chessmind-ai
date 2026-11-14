import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { puzzle } from "./fixtures";
import { MockPgnError, validateMockPgn } from "./pgn-rules";

describe("FR-02 mock PGN validation follows D6", () => {
  it("strips a UTF-8 BOM and accepts one legal game", () => {
    expect(validateMockPgn("\uFEFF[Event \"Fixture\"]\n1. e4 e5 2. Nf3 Nc6 1-0")).toContain("1. e4");
  });
  it("rejects multiple games", () => {
    expect(() => validateMockPgn("[Event \"A\"]\n1. e4 1-0\n[Event \"B\"]\n1. d4 0-1")).toThrowError(MockPgnError);
  });
  it("rejects variants and games without moves", () => {
    expect(() => validateMockPgn("[Variant \"Chess960\"]\n1. e4 1-0")).toThrowError(/standard chess/);
    expect(() => validateMockPgn("[Event \"Empty\"]\n1-0")).toThrowError(/at least one move/);
  });
  it("rejects illegal move text", () => {
    expect(() => validateMockPgn("1. e5 1-0")).toThrowError(/illegal move/);
  });
  it("FR-12 mock puzzle solution is a legal winning capture", () => {
    const board = new Chess(puzzle.fen);
    const move = board.move({ from: "a6", to: "b6" });
    expect(move.captured).toBe("q");
    expect(puzzle.difficulty).toBe("easy");
  });
});
