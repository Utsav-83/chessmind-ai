import { describe, expect, it } from "vitest";
import type { components } from "../../api/schema";
import { gameSentence, summarise } from "./AnalysisReport";

type PositionAnalysis = components["schemas"]["PositionAnalysis"];

function position(overrides: Partial<PositionAnalysis>): PositionAnalysis {
  return {
    id: "00000000-0000-0000-0000-000000000000",
    game_id: "00000000-0000-0000-0000-000000000001",
    ply: 1,
    fen: overrides.ply===2?"rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1":"rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
    played_move: "e2e4",
    eval_before: { perspective: "white", cp: 0 },
    eval_after: { perspective: "white", cp: 20 },
    eval_loss: 5,
    best_move: "e2e4",
    pv: ["e2e4"],
    depth: 16,
    nodes: 10,
    label: "best",
    is_critical: false,
    ...overrides,
  };
}

describe("summarise", () => {
  it("excludes ply 0 from counts and mean loss", () => {
    const positions = [
      position({ ply: 0, played_move: null, eval_loss: 999, label: "blunder" }),
      position({ ply: 1, label: "blunder", eval_loss: 20 }),
      position({ ply: 2, label: "mistake", eval_loss: 10 }),
    ];
    const summary = summarise(positions);
    expect(summary.counts).toEqual({ best: 0, good: 0, inaccuracy: 0, mistake: 1, blunder: 1 });
    expect(summary.meanLossWhite).toBe(20);
    expect(summary.meanLossBlack).toBe(10);
    expect(summary.whiteCount).toBe(1);
    expect(summary.blackCount).toBe(1);
  });

  it("returns zeroes when only ply 0 exists", () => {
    const summary = summarise([position({ ply: 0, played_move: null })]);
    expect(summary.counts).toEqual({ best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 });
    expect(summary.meanLossWhite).toBe(0);
    expect(summary.meanLossBlack).toBe(0);
  });
});

describe("gameSentence", () => {
  it("builds a plain-language summary excluding ply 0", () => {
    const positions = [
      position({ ply: 0, label: "blunder" }),
      position({ ply: 3, label: "blunder", played_move: "g4" }), // move 2, White
      position({ ply: 6, label: "blunder", played_move: "g5" }), // move 3, Black
      position({ ply: 9, label: "mistake", played_move: "d5" }), // move 5, White
    ];
    expect(gameSentence(positions)).toBe("White made 1 blunder; Black made 1 blunder; White made 1 mistake.");
  });

  it("reports a clean game", () => {
    expect(gameSentence([position({ ply: 1, label: "best" })])).toBe(
      "No blunders, mistakes, inaccuracies or good moves in this game.",
    );
  });
});
