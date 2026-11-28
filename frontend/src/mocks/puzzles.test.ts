import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { debugCatalog, hintsUsed, isLegalPuzzleSubmission, nextPuzzle, nextPuzzleSequential, puzzleHint, stripSolution, submitAttempt } from "./puzzles";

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
    const pin = debugCatalog().find((item) => item.id === "55555555-5555-4555-8555-000000000002");
    expect(pin?.verification_status).toBe("rejected_ambiguous");
    expect(seen.has(pin!.id)).toBe(false);
  });

  it("cycles through every verified puzzle in catalog order without repeating the current one", () => {
    const expected = debugCatalog()
      .filter((item) => item.verification_status === "verified")
      .map((item) => item.id);
    const sequence = Array.from({ length: expected.length + 1 }, () => nextPuzzleSequential().id);

    expect(sequence.slice(0, expected.length)).toEqual(expected);
    expect(sequence[expected.length]).toBe(expected[0]);
    for (let index = 1; index < sequence.length; index += 1) {
      expect(sequence[index]).not.toBe(sequence[index - 1]);
    }
  });

  it("FR-12 verifies every verified catalog line with chess.js and its declared outcome", () => {
    const pieceValues: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
    const materialBalance = (board: Chess): number => board.board().flat().reduce((balance, piece) => {
      if (!piece) return balance;
      const value = pieceValues[piece.type];
      return balance + (piece.color === "w" ? value : -value);
    }, 0);

    const verified = debugCatalog().filter((item) => item.verification_status === "verified");
    expect(verified).toHaveLength(7);
    expect(verified.map((item) => item.theme)).toEqual(
      expect.arrayContaining(["hanging_piece", "fork", "pin", "back_rank_mate", "mate_in_n"]),
    );
    for (const item of verified) {
      expect(item.expectedOutcome, item.theme + " must declare its verified result").toBeDefined();
      const board = new Chess(item.fen);
      expect(board.turn() === "w" ? "white" : "black").toBe(item.side_to_move);
      const initialBalance = materialBalance(board);

      for (const solverMove of item.solution.solver_moves) {
        const move = board.move({
          from: solverMove.slice(0, 2),
          to: solverMove.slice(2, 4),
          promotion: solverMove.slice(4) || undefined,
        });
        expect(move, item.theme + ": solver move " + solverMove + " must be legal").toBeTruthy();
        const engineReply = item.solution.engine_replies[solverMove];
        if (engineReply) {
          const reply = board.move({
            from: engineReply.slice(0, 2),
            to: engineReply.slice(2, 4),
            promotion: engineReply.slice(4) || undefined,
          });
          expect(reply, item.theme + ": engine reply " + engineReply + " must be legal").toBeTruthy();
        }
      }

      if (item.expectedOutcome?.kind === "mate") {
        expect(board.isCheckmate(), item.theme + " line must end in checkmate").toBe(true);
      } else if (item.expectedOutcome?.kind === "material") {
        const gain = materialBalance(board) - initialBalance;
        const winnerGain = item.expectedOutcome.winner === "white" ? gain : -gain;
        expect(
          winnerGain,
          item.theme + " line must win at least " + item.expectedOutcome.minimumGain + " points of material",
        ).toBeGreaterThanOrEqual(item.expectedOutcome.minimumGain);
      }
    }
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

  it("provides progressive hints for a verified puzzle", () => {
    const puzzle = nextPuzzle(0);
    expect(puzzle.theme).toBe("back_rank_mate");
    const first = puzzleHint(puzzle.id);
    expect(first?.hint).toContain("Theme:");
    expect(hintsUsed(puzzle.id)).toBe(1);
    const second = puzzleHint(puzzle.id);
    expect(second?.hint).toContain("from-square");
    expect(hintsUsed(puzzle.id)).toBe(2);

    const solved = submitAttempt(puzzle.id, { submitted_moves: ["a1a8"], hints_used: 2 });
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
