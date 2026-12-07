import { describe, it, expect, beforeEach } from "vitest";
import { Chess } from "chess.js";
import { debugCatalog, nextPuzzle, nextPuzzleSequential, nextPuzzleForTheme, puzzleHint, findPuzzle, resetHintCounts, submitAttempt } from "./puzzles";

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

describe("Hint state persistence across moves", () => {
  it("hints_used === 2 after 2 hints plus a submitted move", () => {
    const puzzleId = "55555555-5555-4555-8555-000000000007"; // pin puzzle
    resetHintCounts();

    // Take 2 hints
    const hint1 = puzzleHint(puzzleId);
    expect(hint1).not.toBeNull();
    expect(hint1!.hints_used).toBe(1);

    const hint2 = puzzleHint(puzzleId, []);
    expect(hint2).not.toBeNull();
    expect(hint2!.hints_used).toBe(2);

    // Submit a move (first solver move)
    const result = submitAttempt(puzzleId, {
      submitted_moves: ["e6e7"],
      give_up: false,
    });
    expect(result).not.toBeNull();
    expect(result!.attempt.hints_used).toBe(2);
    expect(result!.status).toBe("in_progress");
  });
});

describe("New hint contract tests", () => {
  // a. puzzle 55555555-5555-4555-8555-000000000007: after submitted_moves ["e6e7","b2f6"], the next hint (piece level) is "Move the pawn on e7"
  it("puzzle 55555555-5555-4555-8555-000000000007: piece hint after two submitted moves is pawn on e7", () => {
    const puzzleId = "55555555-5555-4555-8555-000000000007";
    resetHintCounts();

    // Take theme and first move hints to advance state
    puzzleHint(puzzleId, []); // theme
    puzzleHint(puzzleId, []); // piece on e6
    puzzleHint(puzzleId, []); // square e6-e7

    // Now with submittedMoves = ["e6e7", "b2f6"], next move is e7e8q, piece on e7 should be pawn
    const hint = puzzleHint(puzzleId, ["e6e7", "b2f6"]);
    expect(hint).not.toBeNull();
    expect(hint!.hint).toBe("Move the pawn on e7");
    expect(hint!.hint_level).toBe("from_square");
  });

  // b. a knight puzzle from the catalog: the piece hint names "knight", not "pawn"
  // Puzzle 0PmYJ has first move g3h5 (knight on g3)
  it("puzzle 0PmYJ: piece hint names knight not pawn", () => {
    const puzzleId = "0PmYJ"; // pin, first move g3h5 - knight on g3
    resetHintCounts();

    // Take theme hint first
    puzzleHint(puzzleId, []);

    // Second hint should be piece on g3 - should be knight
    const hint = puzzleHint(puzzleId, []);
    expect(hint).not.toBeNull();
    expect(hint!.hint).toContain("knight");
    expect(hint!.hint).not.toContain("pawn");
  });

  // c. next-move hints over two moves: with [] the hint targets solver_moves[0], with [solver_moves[0]] it targets solver_moves[1]
  it("next-move hints: [] targets solver_moves[0], [solver_moves[0]] targets solver_moves[1]", () => {
    const puzzleId = "55555555-5555-4555-8555-000000000007"; // solver_moves: ["e6e7", "b2f6", "e7e8q"]
    resetHintCounts();

    // With [] - targets first move e6e7
    const hint1 = puzzleHint(puzzleId, []);
    expect(hint1).not.toBeNull();
    expect(hint1!.hint).toContain("Theme: pin"); // first hint is theme

    const hint2 = puzzleHint(puzzleId, []);
    expect(hint2).not.toBeNull();
    expect(hint2!.hint).toBe("Move the pawn on e6"); // piece hint for e6e7

    // Now submit first move and take hint - should target second move b2f6
    resetHintCounts();
    puzzleHint(puzzleId, []); // theme
    puzzleHint(puzzleId, []); // piece e6
    puzzleHint(puzzleId, []); // square e6-e7

    const hint3 = puzzleHint(puzzleId, ["e6e7"]);
    expect(hint3).not.toBeNull();
    expect(hint3!.hint).toBe("Move the queen on b2"); // piece hint for b2f6 (queen on b2)
  });

  // e. each piece name (knight, bishop, rook, queen, king, pawn) appears in at least one hint across the catalog
  it("every piece name appears in at least one hint across the catalog", () => {
    const pieceNames = ["knight", "bishop", "rook", "queen", "king", "pawn"];
    const foundPieces = new Set<string>();

    for (const entry of published) {
      const { id } = entry;
      resetHintCounts();

      // Get piece hint for this puzzle (skip theme)
      puzzleHint(id, []); // theme
      const pieceHint = puzzleHint(id, []);
      if (pieceHint) {
        for (const p of pieceNames) {
          if (pieceHint.hint.toLowerCase().includes(p)) {
            foundPieces.add(p);
          }
        }
      }
    }

    const missing = pieceNames.filter((p) => !foundPieces.has(p));
    if (missing.length > 0) {
      console.log("Missing piece names in hints:", missing);
    }
    // Assert that all 6 piece names appear
    expect(missing).toHaveLength(0);
  });

  // New tests for hint behavior with remaining_for_move
  it("puzzle 55555555-5555-4555-8555-000000000004: after one hint label is 'Hint (1 used)' and button enabled", () => {
    const puzzleId = "55555555-5555-4555-8555-000000000004"; // mate in n, 2 moves
    resetHintCounts();

    // First hint: theme
    const hint1 = puzzleHint(puzzleId, []);
    expect(hint1).not.toBeNull();
    expect(hint1!.hint).toBe("Theme: mate in n");
    expect(hint1!.hints_used).toBe(1);
    expect(hint1!.remaining_for_move).toBe(2); // piece + square remain

    // Second hint: piece
    const hint2 = puzzleHint(puzzleId, []);
    expect(hint2).not.toBeNull();
    expect(hint2!.hint).toBe("Move the knight on h5");
    expect(hint2!.hints_used).toBe(2);
    expect(hint2!.remaining_for_move).toBe(1); // square remains

    // Third hint: square
    const hint3 = puzzleHint(puzzleId, []);
    expect(hint3).not.toBeNull();
    expect(hint3!.hint).toBe("Play from h5 to f6.");
    expect(hint3!.hints_used).toBe(3);
    expect(hint3!.remaining_for_move).toBe(0);

    // Fourth hint: null (exhausted)
    const hint4 = puzzleHint(puzzleId, []);
    expect(hint4).toBeNull();
  });

  it("after a correct first move on a multi-move puzzle, hints are available again", () => {
    const puzzleId = "55555555-5555-4555-8555-000000000007"; // pin, 3 moves: e6e7, b2f6, e7e8q
    resetHintCounts();

    // Take theme hint for first move
    puzzleHint(puzzleId, []);
    // Take piece hint for first move
    puzzleHint(puzzleId, []);
    // Take square hint for first move
    puzzleHint(puzzleId, []);

    // Now submit first move e6e7 (correct, in_progress)
    const result = submitAttempt(puzzleId, {
      submitted_moves: ["e6e7"],
      give_up: false,
    });
    expect(result).not.toBeNull();
    expect(result!.status).toBe("in_progress");

    // Now hints should be available for the second move (b2f6)
    const hint1 = puzzleHint(puzzleId, ["e6e7"]);
    expect(hint1).not.toBeNull();
    expect(hint1!.hint).toBe("Move the queen on b2");
    expect(hint1!.remaining_for_move).toBe(1); // square remains for this move

    const hint2 = puzzleHint(puzzleId, ["e6e7"]);
    expect(hint2).not.toBeNull();
    expect(hint2!.hint).toBe("Play from b2 to f6.");
    expect(hint2!.remaining_for_move).toBe(0);

    const hint3 = puzzleHint(puzzleId, ["e6e7"]);
    expect(hint3).toBeNull();
  });
});