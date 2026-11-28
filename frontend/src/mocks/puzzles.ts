import type { components } from "../api/schema";
import { Chess } from "chess.js";

export type Puzzle = components["schemas"]["Puzzle"];
export type Attempt = components["schemas"]["Attempt"];
type PuzzleGeneration = components["schemas"]["PuzzleGeneration"];
type Job = components["schemas"]["Job"];

export type PuzzleSolution = {
  solver_moves: string[];
  engine_replies: Record<string, string>;
};

type CatalogEntry = {
  puzzle: Puzzle;
  solution: PuzzleSolution;
  expectedOutcome?:
    | { kind: "mate" }
    | { kind: "material"; winner: "white" | "black"; minimumGain: number };
};

type CatalogEntryOptions = {
  verification_status?: string;
  expectedOutcome?: CatalogEntry["expectedOutcome"];
};

function entry(
  id: string,
  fen: string,
  side_to_move: "white" | "black",
  theme: string,
  difficulty: "easy" | "medium" | "hard",
  solution: PuzzleSolution,
  options: CatalogEntryOptions = {},
): CatalogEntry {
  return {
    puzzle: {
      id,
      source_game_id: null,
      source_position_id: null,
      owner_user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      fen,
      side_to_move,
      theme,
      difficulty,
      verification_status: (options.verification_status ?? "verified") as Puzzle["verification_status"],
      mock: true,
    },
    solution,
    expectedOutcome: options.expectedOutcome,
  };
}

const catalog: CatalogEntry[] = [
  entry(
    "55555555-5555-4555-8555-000000000001",
    "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
    "white",
    "back_rank_mate",
    "easy",
    { solver_moves: ["a1a8"], engine_replies: {} },
    { expectedOutcome: { kind: "mate" } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000004",
    "r1b1rqk1/pp3p1p/2n1p1pQ/3p3N/3P4/2PB4/P4PPP/R4RK1 w - - 3 18",
    "white",
    "mate_in_n",
    "medium",
    {
      solver_moves: ["h5f6", "h6h7"],
      engine_replies: { h5f6: "g8h8" },
    },
    { expectedOutcome: { kind: "mate" } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000002",
    "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
    "white",
    "pin",
    "medium",
    {
      solver_moves: ["g1f3", "f1b5"],
      engine_replies: { g1f3: "b8c6" },
    },
    { verification_status: "rejected_ambiguous" },
  ),
  entry(
    "55555555-5555-4555-8555-000000000003",
    "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
    "white",
    "ambiguous_candidate",
    "easy",
    { solver_moves: ["a1a8", "a1a7"], engine_replies: {} },
    { verification_status: "rejected_ambiguous" },
  ),
  entry(
    "55555555-5555-4555-8555-000000000005",
    "1kbr3r/ppp1n3/5q1b/4Bp1p/2BP3N/1QP2R1P/PP3KP1/7R b - - 5 23",
    "black",
    "hanging_piece",
    "medium",
    {
      solver_moves: ["f6h4", "h4g5"],
      engine_replies: { f6h4: "g2g3" },
    },
    { expectedOutcome: { kind: "material", winner: "black", minimumGain: 3 } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000006",
    "r1b3rk/2q2p2/1n2p2n/p2pP1NP/P1pP1QP1/1pP5/1P3PB1/R3R1K1 w - - 5 27",
    "white",
    "fork",
    "hard",
    {
      solver_moves: ["f4f6", "f6h6"],
      engine_replies: { f4f6: "g8g7" },
    },
    { expectedOutcome: { kind: "material", winner: "white", minimumGain: 3 } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000007",
    "5r1k/7p/2p1PqpP/p4p2/5P2/1P2P3/1Q4PK/8 w - - 1 38",
    "white",
    "pin",
    "hard",
    {
      solver_moves: ["e6e7", "b2f6", "e7e8q"],
      engine_replies: { e6e7: "h8g8", b2f6: "f8f6" },
    },
    { expectedOutcome: { kind: "material", winner: "white", minimumGain: 8 } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000008",
    "7k/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
    "white",
    "back_rank_mate",
    "easy",
    {
      solver_moves: ["a1a8"],
      engine_replies: {},
    },
    { expectedOutcome: { kind: "mate" } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000009",
    "7k/5ppp/5KQ1/8/8/8/8/8 w - - 0 1",
    "white",
    "mate_in_n",
    "easy",
    {
      solver_moves: ["g6g7"],
      engine_replies: {},
    },
    { expectedOutcome: { kind: "mate" } },
  ),
];

const published = catalog.filter((item) => item.puzzle.verification_status === "verified");

const hintCounts = new Map<string, number>();

export function stripSolution(puzzle: Puzzle & { solution_json?: unknown }): Puzzle {
  const rest = { ...puzzle };
  delete rest.solution_json;
  return rest;
}

export function nextPuzzle(offset = 0): Puzzle {
  const index = ((offset % published.length) + published.length) % published.length;
  const pick = published[index];
  hintCounts.set(pick.puzzle.id, 0);
  return stripSolution(pick.puzzle);
}

let puzzleCursor = 0;
let lastPuzzleId: string | null = null;

export function nextPuzzleSequential(): Puzzle {
  if (published.length === 0) throw new Error("No verified mock puzzles are available");
  let index = puzzleCursor % published.length;
  if (published.length > 1 && published[index].puzzle.id === lastPuzzleId) {
    index = (index + 1) % published.length;
  }
  const puzzle = nextPuzzle(index);
  lastPuzzleId = puzzle.id;
  puzzleCursor = (index + 1) % published.length;
  return puzzle;
}

export function nextPuzzleForTheme(theme: string): Puzzle | null {
  const index = published.findIndex((item) => item.puzzle.theme === theme);
  if (index < 0) return null;
  const puzzle = nextPuzzle(index);
  lastPuzzleId = puzzle.id;
  puzzleCursor = (index + 1) % published.length;
  return puzzle;
}

export function findPuzzle(id: string): CatalogEntry | null {
  return catalog.find((item) => item.puzzle.id === id) ?? null;
}

export function puzzleHint(puzzleId: string): { hint: string; hints_used: number; hint_level: "theme" | "from_square" | "move" } | null {
  const found = findPuzzle(puzzleId);
  if (!found || found.puzzle.verification_status !== "verified") return null;
  const used = hintCounts.get(puzzleId) ?? 0;
  const first = found.solution.solver_moves[0];
  const hints_used = used + 1;
  hintCounts.set(puzzleId, hints_used);
  if (used === 0) {
    return { hint: `Theme: ${found.puzzle.theme.replaceAll("_", " ")}`, hints_used, hint_level: "theme" };
  }
  if (used === 1) {
    return { hint: `First move from-square: ${first.slice(0, 2)}`, hints_used, hint_level: "from_square" };
  }
  return { hint: `First move: ${first}`, hints_used, hint_level: "move" };
}

export function hintsUsed(puzzleId: string): number {
  return hintCounts.get(puzzleId) ?? 0;
}

export type SubmitResult = {
  attempt: Attempt;
  status: "incorrect" | "in_progress" | "correct" | "gave_up";
  engine_reply?: string;
  solution?: PuzzleSolution;
};

export function submitAttempt(
  puzzleId: string,
  body: { submitted_moves?: string[]; hints_used?: number; duration_ms?: number; give_up?: boolean },
): SubmitResult | null {
  const found = findPuzzle(puzzleId);
  if (!found || found.puzzle.verification_status !== "verified") return null;

  const submitted = body.submitted_moves ?? [];
  const hints = hintsUsed(puzzleId);
  const line = found.solution.solver_moves;
  const giveUp = body.give_up === true;

  const isPrefix =
    submitted.length <= line.length && submitted.every((move, index) => move === line[index]);
  const isFull = isPrefix && submitted.length === line.length && line.length > 0;

  let status: SubmitResult["status"];
  if (giveUp) status = "gave_up";
  else if (isFull) status = "correct";
  else if (isPrefix && submitted.length > 0) status = "in_progress";
  else status = "incorrect";

  const isCorrect = status === "correct";
  const reveal = isCorrect || status === "gave_up";
  if (reveal) hintCounts.delete(puzzleId);
  const engine_reply = status === "in_progress" ? found.solution.engine_replies[submitted[submitted.length - 1]] : undefined;

  const attempt: Attempt = {
    id: crypto.randomUUID(),
    puzzle_id: puzzleId,
    submitted_moves: submitted,
    is_correct: isCorrect,
    hints_used: hints,
    duration_ms: body.duration_ms ?? null,
    attempted_at: new Date().toISOString(),
    status,
    ...(engine_reply ? { engine_reply } : {}),
    ...(reveal
      ? { solution_json: { solver_moves: line, engine_replies: found.solution.engine_replies } }
      : {}),
  };

  return {
    attempt,
    status,
    ...(engine_reply ? { engine_reply } : {}),
    ...(reveal
      ? { solution: { solver_moves: line, engine_replies: found.solution.engine_replies } }
      : {}),
  };
}

export function isLegalPuzzleSubmission(puzzleId: string, submittedMoves: string[]): boolean {
  const found = findPuzzle(puzzleId);
  if (!found || found.puzzle.verification_status !== "verified") return true;
  const board = new Chess(found.puzzle.fen);
  const line = found.solution.solver_moves;
  const engineReplies = found.solution.engine_replies;
  for (let index = 0; index < submittedMoves.length; index += 1) {
    const raw = submittedMoves[index];
    let move;
    try {
      move = /^[a-h][1-8][a-h][1-8][nbrqk]?$/.test(raw)
        ? board.move({ from: raw.slice(0, 2), to: raw.slice(2, 4), promotion: raw.slice(4) || undefined })
        : board.move(raw);
    } catch {
      return false;
    }
    if (!move) return false;
    const canonical = `${move.from}${move.to}${move.promotion ?? ""}`;
    // Apply engine reply if this solver move has one and there are more solver moves
    if (index < line.length - 1) {
      const reply = engineReplies[canonical];
      if (reply) {
        try {
          const response = board.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply.slice(4) || undefined });
          if (!response) return false;
        } catch {
          return false;
        }
      }
    }
  }
  return true;
}

export function puzzleGenerationForGame(gameId: string, userId: string): PuzzleGeneration {
  const job: Job = {
    id: crypto.randomUUID(),
    game_id: gameId,
    user_id: userId,
    status: "queued",
    progress: 0,
    job_type: "puzzle_verify",
    settings_json: {},
    created_at: new Date().toISOString(),
    mock: true,
  };
  return { candidate_count: 1, jobs: [job] };
}

export function debugCatalog(): {
  id: string;
  fen: string;
  side_to_move: "white" | "black";
  theme: string;
  verification_status: string;
  solution: PuzzleSolution;
  expectedOutcome: CatalogEntry["expectedOutcome"];
}[] {
  return catalog.map((item) => ({
    id: item.puzzle.id,
    fen: item.puzzle.fen,
    side_to_move: item.puzzle.side_to_move,
    theme: item.puzzle.theme,
    verification_status: item.puzzle.verification_status,
    solution: item.solution,
    expectedOutcome: item.expectedOutcome,
  }));
}
