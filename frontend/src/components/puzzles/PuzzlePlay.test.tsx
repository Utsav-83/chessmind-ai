import { describe, it, expect } from "vitest";
import { isUci, buildSanFromSolution } from "./PuzzlePlay";

it.each(["q", "r", "b", "n"])("FR-13 accepts promotion to %s for either color", piece => {
  expect(isUci("e7e8" + piece)).toBe(true);
  expect(isUci("e2e1" + piece)).toBe(true);
});

it("FR-13 rejects king promotion", () => {
  expect(isUci("e7e8k")).toBe(false);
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