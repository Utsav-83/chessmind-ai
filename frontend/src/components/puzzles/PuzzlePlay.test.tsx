import { describe, it, expect } from "vitest";
import { uciFromDrop, buildSanFromSolution } from "./PuzzlePlay";

describe("uciFromDrop", () => {
  // White pawn to last rank (8th) - should append q
  it("white pawn dropped on 8th rank appends 'q'", () => {
    const result = uciFromDrop("e7", "e8", "wp");
    expect(result).toBe("e7e8q");
  });

  // Black pawn to last rank (1st) - should append q
  it("black pawn dropped on 1st rank appends 'q'", () => {
    const result = uciFromDrop("e2", "e1", "bp");
    expect(result).toBe("e2e1q");
  });

  // Non-pawn to last rank - should NOT append q
  it("non-pawn (knight) dropped on last rank does not append 'q'", () => {
    const result = uciFromDrop("g1", "g8", "wN");
    expect(result).toBe("g1g8");
  });

  // Pawn to non-last rank - should NOT append q
  it("pawn dropped on non-last rank does not append 'q'", () => {
    const result = uciFromDrop("e2", "e4", "wp");
    expect(result).toBe("e2e4");
  });
});

describe("buildSanFromSolution", () => {
  it("builds correct SAN for puzzle 55555555-5555-4555-8555-000000000004", () => {
    const fen = "r1b1rqk1/pp3p1p/2n1p1pQ/3p3N/3P4/2PB4/P4PPP/R4RK1 w - - 3 18";
    const solverMoves = ["h5f6", "h6h7"];
    const engineReplies: Record<string, string> = { h5f6: "g8h8" };
    
    const sanMoves = buildSanFromSolution(fen, solverMoves, engineReplies);
    expect(sanMoves.join(" ")).toBe("1. Nf6+ Kh8 Qxh7#");
  });
});