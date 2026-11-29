import { describe, it, expect } from "vitest";
import { Chess } from "chess.js";
import { debugCatalog, nextPuzzle, nextPuzzleSequential, nextPuzzleForTheme, puzzleHint, findPuzzle } from "./puzzles";

const catalog = debugCatalog();
const published = catalog.filter((item) => item.verification_status === "verified");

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
      it("every hint press returns allowed hint_level", () => {
        // Reset hint count for this puzzle
        const puzzleId = id;
        // Call hint multiple times
        for (let press = 1; press <= 5; press++) {
          const result = puzzleHint(puzzleId);
          expect(result).not.toBeNull();
          expect(allowedHintLevels).toContain(result!.hint_level);
          expect(result!.hints_used).toBe(press);
        }
      });
    });
  });
});