import type { components } from "../api/schema";

export type Puzzle = components["schemas"]["Puzzle"];
export type Attempt = components["schemas"]["Attempt"];

export type PuzzleSolution = {
  solver_moves: string[];
  engine_replies: Record<string, string>;
};

type CatalogEntry = {
  puzzle: Puzzle;
  solution: PuzzleSolution;
};

function entry(
  id: string,
  fen: string,
  side_to_move: "white" | "black",
  theme: string,
  difficulty: "easy" | "medium" | "hard",
  solution: PuzzleSolution,
  verification_status = "verified_mock",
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
      solution_json: undefined,
      verification_status,
      mock: true,
    },
    solution,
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
  ),
  entry(
    "55555555-5555-4555-8555-000000000003",
    "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
    "white",
    "ambiguous_candidate",
    "easy",
    { solver_moves: ["a1a8", "a1a7"], engine_replies: {} },
    "rejected_ambiguous",
  ),
];

const published = catalog.filter((item) => item.puzzle.verification_status === "verified_mock");

const hintCounts = new Map<string, number>();

export function stripSolution(puzzle: Puzzle): Puzzle {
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

export function nextPuzzleSequential(): Puzzle {
  const puzzle = nextPuzzle(puzzleCursor);
  puzzleCursor = (puzzleCursor + 1) % published.length;
  return puzzle;
}

export function findPuzzle(id: string): CatalogEntry | null {
  return catalog.find((item) => item.puzzle.id === id) ?? null;
}

export function puzzleHint(puzzleId: string): { hint: string } | null {
  const found = findPuzzle(puzzleId);
  if (!found || found.puzzle.verification_status !== "verified_mock") return null;
  const used = hintCounts.get(puzzleId) ?? 0;
  const first = found.solution.solver_moves[0];
  if (used === 0) {
    hintCounts.set(puzzleId, 1);
    return { hint: `Theme: ${found.puzzle.theme.replaceAll("_", " ")}` };
  }
  hintCounts.set(puzzleId, used + 1);
  return { hint: `First move from-square: ${first.slice(0, 2)}` };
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
  if (!found || found.puzzle.verification_status !== "verified_mock") return null;

  const submitted = body.submitted_moves ?? [];
  const hints = body.hints_used ?? hintsUsed(puzzleId);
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

export function generatedPuzzleForGame(gameId: string): Puzzle {
  const base = published[0].puzzle;
  return stripSolution({
    ...base,
    id: crypto.randomUUID(),
    source_game_id: gameId,
    theme: "hanging_piece",
  });
}

export function debugCatalog(): { id: string; fen: string; theme: string; verification_status: string }[] {
  return catalog.map((item) => ({
    id: item.puzzle.id,
    fen: item.puzzle.fen,
    theme: item.puzzle.theme,
    verification_status: item.puzzle.verification_status,
  }));
}
