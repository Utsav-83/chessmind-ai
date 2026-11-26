import { describe, expect, it } from "vitest";
import type { components } from "../api/schema";
import { positionsForGame, winProbability } from "./analysis";
import { games } from "./fixtures";
import { extractMoves } from "./pgn-rules";

type Game = components["schemas"]["Game"];

const foolMate: Game = {
  ...games[0],
  id: "99999999-9999-4999-8999-999999999999",
  pgn_text: '[Event "Fool"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1',
};

describe("D4 win probability", () => {
  it("returns 50 for a balanced eval", () => {
    expect(winProbability({ perspective: "white", cp: 0 })).toBeCloseTo(50, 5);
  });

  it("returns 100 when White mates and 0 when White is mated", () => {
    expect(winProbability({ perspective: "white", mate_in: 2 })).toBe(100);
    expect(winProbability({ perspective: "white", mate_in: -1 })).toBe(0);
  });

  it("is monotonic in cp", () => {
    const low = winProbability({ perspective: "white", cp: -200 });
    const high = winProbability({ perspective: "white", cp: 200 });
    expect(high).toBeGreaterThan(low);
  });
});

describe("positionsForGame", () => {
  it("FR-04 includes ply 0 and marks 2.g4 as a critical blunder", () => {
    const positions = positionsForGame(foolMate);
    expect(positions).toHaveLength(5);
    expect(positions[0]).toMatchObject({ ply: 0, played_move: null, eval_before: { perspective: "white", cp: 0 }, eval_after: { perspective: "white", cp: 0 } });
    const blunder = positions.find((item) => item.ply === 3);
    expect(blunder?.label).toBe("blunder");
    expect(blunder?.is_critical).toBe(true);
    expect(blunder?.played_move).toBe("g4");
    expect(blunder?.eval_loss ?? 0).toBeGreaterThanOrEqual(20);
  });

  it("FR-04 keeps every mock flag true and every label in the D4 set", () => {
    const positions = positionsForGame(games[0]);
    const labels = new Set(["best", "good", "inaccuracy", "mistake", "blunder"]);
    for (const position of positions) {
      expect(position.mock).toBe(true);
      expect(labels.has(position.label)).toBe(true);
      expect(position.game_id).toBe(games[0].id);
    }
  });

  it("FR-04 is deterministic and includes initial row for arbitrary legal PGNs", () => {
    const custom: Game = {
      ...games[0],
      id: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
      pgn_text: '[Event "Other"]\n\n1. e4 c5 2. Nf3 d6 1/2-1/2',
    };
    const first = positionsForGame(custom);
    const second = positionsForGame(custom);
    expect(first).toEqual(second);
    expect(first).toHaveLength(extractMoves(custom.pgn_text).length + 1);
    expect(first[0].ply).toBe(0);
    for (const position of first) {
      expect(position.mock).toBe(true);
      expect(position.eval_loss ?? 99).toBeLessThan(20);
    }
  });
});
