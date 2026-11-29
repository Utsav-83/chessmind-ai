import { describe, it, expect, beforeEach } from "vitest";
import { Chess } from "chess.js";
import { debugCatalog, nextPuzzle, nextPuzzleSequential, nextPuzzleForTheme, puzzleHint, findPuzzle, resetHintCounts } from "./puzzles";

const catalog = debugCatalog();
const published = catalog.filter((item) => item.verification_status === "verified");

beforeEach(() => {
  resetHintCounts();
});

describe("Mock puzzle catalog validation", () => {
  const verifiedCatalog = catalog.filter((item) => item.verification_status === "verified");

  it("should have at least one verified puzzle", () => {
    expect(verifiedCatalog.length).toBeGreaterThan(0);
  });

  for (const entry of verifiedCatalog) {
    const { id, fen, side_to_move, theme, difficulty, solution } = entry;
    const { solver_moves, engine_replies } = solution;

    describe(`Puzzle ${id} (${theme}, ${difficulty}, ${side_to_move})`, () => {
      it("FEN should load and side to move should match label", () => {
        const chess = new Chess(fen);
        expect(chess.turn()).toBe(side_to_move === "white" ? "w" : "b");
      });

      it("every solver move should be legal in sequence from the FEN", () => {
        const chess = new Chess(fen);
        const errors: string[] = [];

        for (let i = 0; i < solver_moves.length; i++) {
          const moveUci = solver_moves[i];
          let move;
          try {
            if (/^[a-h][1-8][a-h][1-8][nbrqk]?$/.test(moveUci)) {
              move = chess.move({
                from: moveUci.slice(0, 2),
                to: moveUci.slice(2, 4),
                promotion: moveUci.slice(4) || undefined,
              });
            } else {
              move = chess.move(moveUci);
            }
          } catch {
            errors.push(`ply ${i + 1}: ${moveUci} threw exception`);
            break;
          }

          if (!move) {
            errors.push(`ply ${i + 1}: ${moveUci} is illegal from current position`);
            break;
          }

          const canonical = `${move.from}${move.to}${move.promotion ?? ""}`;
          if (canonical !== moveUci) {
            errors.push(`ply ${i + 1}: move ${moveUci} canonicalizes to ${canonical}`);
          }

          // Apply engine reply if this is not the last solver move
          if (i + 1 < solver_moves.length) {
            const reply = engine_replies[canonical];
            if (!reply) {
              errors.push(`ply ${i + 1}: no engine reply defined for ${canonical}`);
              break;
            }
            try {
              const response = chess.move({
                from: reply.slice(0, 2),
                to: reply.slice(2, 4),
                promotion: reply.slice(4) || undefined,
              });
              if (!response) {
                errors.push(`ply ${i + 1}: engine reply ${reply} is illegal`);
                break;
              }
            } catch {
              errors.push(`ply ${i + 1}: engine reply ${reply} threw exception`);
              break;
            }
          }
        }

        if (errors.length > 0) {
          console.error(`\n=== PUZZLE ${id} FAILURES ===`);
          console.error(`FEN: ${fen}`);
          console.error(`Side to move: ${side_to_move}`);
          console.error(`Solution: ${solver_moves.join(" ")}`);
          console.error(`Engine replies: ${JSON.stringify(engine_replies)}`);
          errors.forEach((e) => console.error(`  - ${e}`));
        }

        expect(errors, `Puzzle ${id} has ${errors.length} legal move failure(s)`).toHaveLength(0);
      });
    });
  }
});

describe("Puzzle selection serves only verified entries", () => {
  it("nextPuzzle serves only verified puzzles over 50 calls", () => {
    for (let i = 0; i < 50; i++) {
      const puzzle = nextPuzzle(i);
      const entry = catalog.find((c) => c.id === puzzle.id);
      expect(entry).toBeDefined();
      expect(entry!.verification_status).toBe("verified");
    }
  });

  it("nextPuzzleSequential serves only verified puzzles over 50 calls", () => {
    for (let i = 0; i < 50; i++) {
      const puzzle = nextPuzzleSequential();
      const entry = catalog.find((c) => c.id === puzzle.id);
      expect(entry).toBeDefined();
      expect(entry!.verification_status).toBe("verified");
    }
  });

  it("nextPuzzleForTheme serves only verified puzzles", () => {
    const themes = [...new Set(published.map((p) => p.theme))];
    for (const theme of themes) {
      const puzzle = nextPuzzleForTheme(theme);
      expect(puzzle).not.toBeNull();
      if (puzzle) {
        const entry = catalog.find((c) => c.id === puzzle!.id);
        expect(entry).toBeDefined();
        expect(entry!.verification_status).toBe("verified");
      }
    }
  });

  it("published array contains only verified entries", () => {
    for (const entry of published) {
      expect(entry.verification_status).toBe("verified");
    }
  });
});

describe("Mock puzzle hints follow contract", () => {
  const allowedHintLevels = ["theme", "from_square"] as const;

  published.forEach((entry) => {
    const { id } = entry;

    describe(`Puzzle ${id} hints`, () => {
      it("every hint press returns allowed hint_level (up to 3 hints)", () => {
        // Reset hint count for this puzzle
        const puzzleId = id;
        // Call hint up to 3 times
        for (let press = 1; press <= 3; press++) {
          const result = puzzleHint(puzzleId);
          expect(result).not.toBeNull();
          expect(allowedHintLevels).toContain(result!.hint_level);
          expect(result!.hints_used).toBe(press);
        }
        // 4th press should return null (capped at 3)
        const result4 = puzzleHint(puzzleId);
        expect(result4).toBeNull();
      });

      it("hint 1: theme", () => {
        const puzzleId = id;
        const result = puzzleHint(puzzleId);
        expect(result).not.toBeNull();
        expect(result!.hint_level).toBe("theme");
        expect(result!.hint).toContain("Theme:");
        expect(result!.hints_used).toBe(1);
      });

      it("hint 2: piece + from-square", () => {
        const puzzleId = id;
        puzzleHint(puzzleId); // press 1
        const result = puzzleHint(puzzleId); // press 2
        expect(result).not.toBeNull();
        expect(result!.hint_level).toBe("from_square");
        expect(result!.hint).toContain("Move the ");
        expect(result!.hint).toContain(" on ");
        expect(result!.hints_used).toBe(2);
      });

      it("hint 3: from and to square", () => {
        const puzzleId = id;
        puzzleHint(puzzleId); // press 1
        puzzleHint(puzzleId); // press 2
        const result = puzzleHint(puzzleId); // press 3
        expect(result).not.toBeNull();
        expect(result!.hint_level).toBe("from_square");
        expect(result!.hint).toContain("Play from ");
        expect(result!.hint).toContain(" to ");
        expect(result!.hints_used).toBe(3);
      });

      it("hint 4+: returns null (capped at 3)", () => {
        const puzzleId = id;
        puzzleHint(puzzleId); // press 1
        puzzleHint(puzzleId); // press 2
        puzzleHint(puzzleId); // press 3
        const result = puzzleHint(puzzleId); // press 4
        expect(result).toBeNull();
      });
    });
  });
});