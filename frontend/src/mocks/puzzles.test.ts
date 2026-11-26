import { describe, expect, it } from "vitest";
import { debugCatalog, hintsUsed, isLegalPuzzleSubmission, nextPuzzle, puzzleHint, stripSolution, submitAttempt } from "./puzzles";

describe("puzzle mock", () => {
  it("never returns solution_json on /next", () => {
    const puzzle = nextPuzzle(0);
    expect("solution_json" in puzzle).toBe(false);
    expect(JSON.stringify(puzzle)).not.toContain("solver_moves");
  });

  it("marks the ambiguous candidate as rejected and keeps it out of /next", () => {
    const statuses = debugCatalog().map((item) => item.verification_status);
    expect(statuses).toContain("rejected_ambiguous");
    const seen = new Set<string>();
    for (let i = 0; i < 4; i += 1) seen.add(nextPuzzle(i).id);
    const rejected = debugCatalog().find((item) => item.verification_status === "rejected_ambiguous");
    expect(seen.has(rejected!.id)).toBe(false);
  });

  it("records an incorrect attempt without revealing the solution", () => {
    const puzzle = nextPuzzle();
    const result = submitAttempt(puzzle.id, { submitted_moves: ["a1a7"], hints_used: 0, duration_ms: 100 });
    expect(result?.status).toBe("incorrect");
    expect(result?.attempt.is_correct).toBe(false);
    expect(result?.attempt.solution_json).toBeUndefined();
    expect(JSON.stringify(result?.attempt)).not.toContain("solver_moves");
  });

  it("FR-12 rejects illegal moves like the real API", () => {
    const puzzle = nextPuzzle(0);
    expect(isLegalPuzzleSubmission(puzzle.id, ["a1b2"])).toBe(false);
    expect(isLegalPuzzleSubmission(puzzle.id, ["a1a8"])).toBe(true);
  });

  it("accepts the back-rank mate and reveals the solution only then", () => {
    const puzzle = nextPuzzle();
    const result = submitAttempt(puzzle.id, { submitted_moves: ["a1a8"], hints_used: 0, duration_ms: 100 });
    expect(result?.status).toBe("correct");
    expect(result?.attempt.is_correct).toBe(true);
    expect(result?.attempt.solution_json).toBeTruthy();
  });

  it("progressive hints and multi-move engine reply", () => {
    const puzzle = nextPuzzle(1);
    expect(puzzle.theme).toBe("pin");
    const first = puzzleHint(puzzle.id);
    expect(first?.hint).toContain("Theme:");
    expect(hintsUsed(puzzle.id)).toBe(1);
    const second = puzzleHint(puzzle.id);
    expect(second?.hint).toContain("from-square");
    expect(hintsUsed(puzzle.id)).toBe(2);

    const afterFirst = submitAttempt(puzzle.id, { submitted_moves: ["g1f3"], hints_used: 2 });
    expect(afterFirst?.status).toBe("in_progress");
    expect(afterFirst?.engine_reply).toBe("b8c6");
    expect(afterFirst?.attempt.solution_json).toBeUndefined();

    const solved = submitAttempt(puzzle.id, { submitted_moves: ["g1f3", "f1b5"], hints_used: 2 });
    expect(solved?.status).toBe("correct");
  });

  it("give_up reveals the solution with is_correct false", () => {
    const puzzle = nextPuzzle(0);
    const result = submitAttempt(puzzle.id, { submitted_moves: [], hints_used: 1, duration_ms: 50, give_up: true });
    expect(result?.status).toBe("gave_up");
    expect(result?.attempt.is_correct).toBe(false);
    expect(result?.attempt.solution_json).toBeTruthy();
  });

  it("stripSolution removes solution_json", () => {
    const puzzle = nextPuzzle();
    expect("solution_json" in stripSolution({ ...puzzle, solution_json: { solver_moves: ["a1a8"] } })).toBe(false);
  });
});
