import { describe, it, expect } from "vitest";
import { winProbability, formatEval, bestMoveArrow, evalBarAriaLabel } from "./EvalBar";
import type { components } from "../../api/schema";

type Evaluation = components["schemas"]["Evaluation"];
type PositionAnalysis = components["schemas"]["PositionAnalysis"];

const basePos = {
  id: "test",
  game_id: "game",
  ply: 1,
  fen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
  played_move: "e2e4",
  eval_before: { perspective: "white" as const, cp: 42 },
  eval_after: { perspective: "white" as const, cp: -29 },
  best_move: "e2e4",
  pv: ["e2e4"],
  depth: 12,
  nodes: 100,
  label: "best" as const,
  is_critical: false,
};

describe("EvalBar utilities", () => {
  describe("winProbability", () => {
    it("returns 100 for positive mate_in (White mates)", () => {
      const evalMate: Evaluation = { perspective: "white", mate_in: 3 };
      expect(winProbability(evalMate)).toBe(100);
    });

    it("returns 0 for negative mate_in (Black mates)", () => {
      const evalMate: Evaluation = { perspective: "white", mate_in: -3 };
      expect(winProbability(evalMate)).toBe(0);
    });

    it("returns 50 for cp=0", () => {
      const evalCp: Evaluation = { perspective: "white", cp: 0 };
      expect(winProbability(evalCp)).toBeCloseTo(50, 1);
    });

    it("returns >50 for positive cp (White advantage)", () => {
      const evalCp: Evaluation = { perspective: "white", cp: 100 };
      expect(winProbability(evalCp)).toBeGreaterThan(50);
    });

    it("returns <50 for negative cp (Black advantage)", () => {
      const evalCp: Evaluation = { perspective: "white", cp: -100 };
      expect(winProbability(evalCp)).toBeLessThan(50);
    });

    it("clamps at 100 for large positive cp", () => {
      const evalCp: Evaluation = { perspective: "white", cp: 10000 };
      expect(winProbability(evalCp)).toBeLessThanOrEqual(100);
    });

    it("clamps at 0 for large negative cp", () => {
      const evalCp: Evaluation = { perspective: "white", cp: -10000 };
      expect(winProbability(evalCp)).toBeGreaterThanOrEqual(0);
    });
  });

  describe("formatEval", () => {
    it("formats mate_in as M{N} for positive", () => {
      expect(formatEval({ perspective: "white", mate_in: 3 })).toBe("M3");
    });

    it("formats mate_in as -M{N} for negative", () => {
      expect(formatEval({ perspective: "white", mate_in: -3 })).toBe("-M3");
    });

    it("formats cp as centipawns with 2 decimals", () => {
      expect(formatEval({ perspective: "white", cp: 42 })).toBe("0.42");
    });

    it("formats negative cp with minus sign", () => {
      expect(formatEval({ perspective: "white", cp: -29 })).toBe("-0.29");
    });

    it("handles zero cp", () => {
      expect(formatEval({ perspective: "white", cp: 0 })).toBe("0.00");
    });
  });

  describe("bestMoveArrow", () => {
    it("returns [from, to, color] for valid UCI", () => {
      const pos = { ...basePos, best_move: "e2e4" };
      expect(bestMoveArrow(pos)).toEqual(["e2", "e4", "#f59e0b"]);
    });

    it("returns undefined for missing best_move", () => {
      const pos = { ...basePos, best_move: undefined };
      expect(bestMoveArrow(pos)).toBeUndefined();
    });

    it("returns undefined for short best_move", () => {
      const pos = { ...basePos, best_move: "e2" };
      expect(bestMoveArrow(pos)).toBeUndefined();
    });
  });

  describe("evalBarAriaLabel", () => {
    it("formats win probability for White", () => {
      expect(evalBarAriaLabel(62)).toBe("White has about 62% chance to win");
    });

    it("handles 0%", () => {
      expect(evalBarAriaLabel(0)).toBe("White has about 0% chance to win");
    });

    it("handles 100%", () => {
      expect(evalBarAriaLabel(100)).toBe("White has about 100% chance to win");
    });
  });

  describe("winProbability extremes", () => {
    it("returns 100 for mate_in > 0", () => {
      expect(winProbability({ perspective: "white", mate_in: 1 })).toBe(100);
    });

    it("returns 0 for mate_in < 0", () => {
      expect(winProbability({ perspective: "white", mate_in: -1 })).toBe(0);
    });

    it("monotonic with cp", () => {
      const p1 = winProbability({ perspective: "white", cp: -100 });
      const p2 = winProbability({ perspective: "white", cp: 0 });
      const p3 = winProbability({ perspective: "white", cp: 100 });
      expect(p1).toBeLessThan(p2);
      expect(p2).toBeLessThan(p3);
    });
  });
});