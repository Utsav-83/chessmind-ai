import type { components } from "../api/schema";
import { extractMoves } from "./pgn-rules";
import { winProbability } from "../lib/win-probability";

export { winProbability };

type Game = components["schemas"]["Game"];
type Job = components["schemas"]["Job"];
type PositionAnalysis = components["schemas"]["PositionAnalysis"];
type Evaluation = components["schemas"]["Evaluation"];

const JOB_DURATION_MS = 1500;

type StoredJob = Job & { clock: number; attempt: number; failFirst: boolean };

const jobs = new Map<string, StoredJob>();

function baseJob(gameId: string, userId: string): Omit<Job, "id" | "status" | "progress" | "created_at"> {
  return {
    game_id: gameId,
    user_id: userId,
    job_type: "analysis",
    settings_json: { depth: 16, multipv: 1 },
    engine_name: "MOCK Stockfish fixture",
    engine_version: "mock-v1",
    depth: 16,
    time_limit_ms: null,
    multipv: 1,
    error: null,
    started_at: null,
    finished_at: null,
    mock: true,
  };
}

export function shouldFailAnalysis(game: Game): boolean {
  return /\[Analysis-Fail\s+"true"\]/i.test(game.pgn_text);
}

export function startAnalysisJob(game: Game, userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"): Job {
  const failFirst = shouldFailAnalysis(game);
  const stored: StoredJob = {
    ...baseJob(game.id, userId),
    id: crypto.randomUUID(),
    status: "queued",
    progress: 0,
    created_at: new Date().toISOString(),
    clock: Date.now(),
    attempt: 1,
    failFirst,
  };
  jobs.set(stored.id, stored);
  return publicJob(stored);
}

function publicJob(stored: StoredJob): Job {
  const job = { ...stored } as Partial<StoredJob>;
  delete job.clock;
  delete job.attempt;
  delete job.failFirst;
  return job as Job;
}

export function tickAnalysisJob(id: string): Job | null {
  const stored = jobs.get(id);
  if (!stored) return null;
  if (stored.status === "completed" || stored.status === "failed" || stored.status === "cancelled") {
    return publicJob(stored);
  }
  const elapsed = Date.now() - stored.clock;
  if (stored.failFirst && stored.attempt === 1 && elapsed >= Math.floor(JOB_DURATION_MS * 0.55)) {
    stored.status = "failed";
    stored.progress = 0.55;
    stored.error = "MOCK_ENGINE_CRASH: simulated engine failure.";
    stored.finished_at = new Date().toISOString();
    return publicJob(stored);
  }
  if (elapsed < 150) {
    stored.status = "queued";
    stored.progress = 0;
    return publicJob(stored);
  }
  stored.status = "running";
  stored.started_at = stored.started_at ?? new Date().toISOString();
  stored.progress = Math.min(1, elapsed / JOB_DURATION_MS);
  if (stored.progress >= 1) {
    stored.status = "completed";
    stored.progress = 1;
    stored.finished_at = stored.finished_at ?? new Date().toISOString();
  }
  return publicJob(stored);
}

export function retryAnalysisJob(id: string): Job | null {
  const stored = jobs.get(id);
  if (!stored) return null;
  stored.status = "queued";
  stored.progress = 0;
  stored.error = null;
  stored.clock = Date.now();
  stored.attempt = 2;
  stored.started_at = null;
  stored.finished_at = null;
  return publicJob(stored);
}

export function cancelAnalysisJob(id: string): Job | null {
  const stored = jobs.get(id);
  if (!stored) return null;
  if (stored.status === "completed" || stored.status === "failed") return publicJob(stored);
  stored.status = "cancelled";
  stored.finished_at = new Date().toISOString();
  return publicJob(stored);
}

export function jobOwner(id: string): string | null {
  return jobs.get(id)?.user_id ?? null;
}

export function latestJobForGame(gameId: string): Job | null {
  let latest: StoredJob | null = null;
  for (const stored of jobs.values()) {
    if (stored.game_id !== gameId) continue;
    if (!latest || stored.clock > latest.clock) latest = stored;
  }
  return latest ? publicJob(latest) : null;
}

export function hasCompletedAnalysis(gameId: string): boolean {
  for (const stored of jobs.values()) {
    if (stored.game_id === gameId && stored.status === "completed") return true;
  }
  return false;
}

function evaluation(cpOrMate: number): Evaluation {
  if (cpOrMate > 9000 || cpOrMate < -9000) {
    return { perspective: "white", mate_in: cpOrMate > 0 ? 1 : -1 };
  }
  return { perspective: "white", cp: cpOrMate };
}

function positionSuffix(gameId: string, ply: number): string {
  const head = hashString(`${gameId}:${ply}`).toString(16).padStart(8, "0");
  const tail = hashString(`${ply}:${gameId}`).toString(16).padStart(8, "0");
  return `${head}${tail.slice(0, 4)}`;
}

function position(
  game: Game,
  ply: number,
  fen: string,
  playedMove: string | null,
  uci: string | null,
  before: number,
  after: number,
  loss: number,
  bestUci: string | null,
  pv: string[],
  label: string,
  isCritical: boolean,
): PositionAnalysis {
  return {
    id: `44444444-4444-4444-8444-${positionSuffix(game.id, ply)}`,
    game_id: game.id,
    ply,
    fen,
    played_move: playedMove,
    eval_before: evaluation(before),
    eval_after: evaluation(after),
    eval_loss: loss,
    best_move: bestUci,
    pv,
    depth: 16,
    nodes: 12000 + ply * 137,
    label,
    is_critical: isCritical,
    mock: true,
  };
}

function initialPosition(game: Game, moves: ReturnType<typeof extractMoves>): PositionAnalysis {
  const initialCp = 0;
  return position(
    game,
    0,
    moves[0].fen_before,
    null,
    null,
    initialCp,
    initialCp,
    0,
    null,
    [],
    "best",
    false,
  );
}

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function handWrittenFoolMate(game: Game, moves: ReturnType<typeof extractMoves>): PositionAnalysis[] {
  const byPly = new Map(moves.map((move) => [move.ply, move]));
  const results: PositionAnalysis[] = [
    position(game, 1, byPly.get(1)?.fen_after ?? moves[0].fen_after, "f3", byPly.get(1)?.uci ?? null, 20, -35, 8, "g1f3", ["e5", "Nc3"], "inaccuracy", false),
    position(game, 2, byPly.get(2)?.fen_after ?? moves[1].fen_after, "e5", byPly.get(2)?.uci ?? null, -35, -25, 2, "g8f6", ["Nc3", "Nf6"], "good", false),
    position(game, 3, byPly.get(3)?.fen_after ?? moves[2].fen_after, "g4", byPly.get(3)?.uci ?? null, -25, -9001, 42, "g1f3", ["Qh4#"], "blunder", true),
    position(game, 4, byPly.get(4)?.fen_after ?? moves[3].fen_after, "Qh4#", byPly.get(4)?.uci ?? null, -9001, -9001, 0, "h4e1", ["Qh4#"], "best", false),
  ];
  return [initialPosition(game, moves), ...results.filter((item) => moves.some((move) => move.ply === item.ply))];
}

function handWrittenOpening(game: Game, moves: ReturnType<typeof extractMoves>, sans: string[]): PositionAnalysis[] {
  const plans: Record<string, { before: number[]; after: number[]; losses: number[]; labels: string[]; best: string[]; pv: string[][] }> = {
    "e4,e5,Nf3,Nc6": {
      before: [0, 25, 20, 30],
      after: [25, 20, 30, 35],
      losses: [0, 1, 0, 2],
      labels: ["best", "good", "best", "good"],
      best: ["e2e4", "g8f6", "f3c6", "f1c4"],
      pv: [["e4", "e5"], ["Nf3", "Nc6"], ["Nc6", "e5"], ["Bc4", "Nf6"]],
    },
    "d4,Nf6,c4,e6": {
      before: [20, 25, 30, 25],
      after: [25, 30, 25, 30],
      losses: [0, 2, 3, 1],
      labels: ["best", "good", "good", "good"],
      best: ["d2d4", "g8f6", "c2c4", "f8e7"],
      pv: [["d4", "Nf6"], ["Nf6", "c4"], ["c4", "e6"], ["Nc3", "Be7"]],
    },
  };
  const plan = plans[sans.join(",")];
  if (!plan) return [];
  return [initialPosition(game, moves), ...moves.map((move, index) =>
    position(
      game,
      move.ply,
      move.fen_after,
      move.san,
      move.uci,
      plan.before[index] ?? 0,
      plan.after[index] ?? 0,
      plan.losses[index] ?? 2,
      plan.best[index] ?? move.uci,
      plan.pv[index] ?? [move.san],
      plan.labels[index] ?? "good",
      false,
    ),
  )];
}

function deterministicPositions(game: Game, moves: ReturnType<typeof extractMoves>): PositionAnalysis[] {
  let previous = 15;
  return [initialPosition(game, moves), ...moves.map((move) => {
    const seed = hashString(move.uci);
    const drift = (seed % 41) - 20;
    const after = Math.max(-800, Math.min(800, previous + drift));
    const loss = 2 + (seed % 3);
    const label = loss < 5 ? "good" : "inaccuracy";
    const bestUci = drift < -8 ? move.uci : move.uci;
    const result = position(
      game,
      move.ply,
      move.fen_after,
      move.san,
      move.uci,
      previous,
      after,
      loss,
      bestUci,
      [move.san],
      label,
      false,
    );
    previous = after;
    return result;
  })];
}

export function positionsForGame(game: Game): PositionAnalysis[] {
  let moves: ReturnType<typeof extractMoves>;
  try {
    moves = game.moves ?? extractMoves(game.pgn_text);
  } catch {
    return [];
  }
  if (moves.length === 0) return [];
  const sans = moves.map((move) => move.san);
  if (sans.join(",") === "f3,e5,g4,Qh4#") return handWrittenFoolMate(game, moves);
  if (sans.join(",") === "e4,e5,Qh5,Nc6,Bc4,Nf6,Qxf7#") return handWrittenScholarsMate(game, moves);
  const handWritten = handWrittenOpening(game, moves, sans);
  if (handWritten.length > 0) return handWritten;
  return deterministicPositions(game, moves);
}

function handWrittenScholarsMate(game: Game, moves: ReturnType<typeof extractMoves>): PositionAnalysis[] {
  const byPly = new Map(moves.map((move) => [move.ply, move]));
  const results: PositionAnalysis[] = [
    position(game, 1, byPly.get(1)?.fen_after ?? moves[0].fen_after, "e4", byPly.get(1)?.uci ?? null, 0, 25, 2, "g1f3", ["e5", "Nc6"], "best", false),
    position(game, 2, byPly.get(2)?.fen_after ?? moves[1].fen_after, "e5", byPly.get(2)?.uci ?? null, 25, 20, 2, "g8f6", ["Nc3", "Nf6"], "good", false),
    position(game, 3, byPly.get(3)?.fen_after ?? moves[2].fen_after, "Qh5", byPly.get(3)?.uci ?? null, 20, 30, 2, "g1f3", ["Nc6", "Nf6"], "best", false),
    position(game, 4, byPly.get(4)?.fen_after ?? moves[3].fen_after, "Nc6", byPly.get(4)?.uci ?? null, 30, 25, 2, "f1c4", ["Nf6", "Bc4"], "good", false),
    position(game, 5, byPly.get(5)?.fen_after ?? moves[4].fen_after, "Bc4", byPly.get(5)?.uci ?? null, 25, 35, 2, "f1c4", ["Nf6", "Bc4"], "best", false),
    position(game, 6, byPly.get(6)?.fen_after ?? moves[5].fen_after, "Nf6", byPly.get(6)?.uci ?? null, 35, 9001, 42, "g1f3", ["Qxf7#"], "blunder", true),
    position(game, 7, byPly.get(7)?.fen_after ?? moves[6].fen_after, "Qxf7#", byPly.get(7)?.uci ?? null, 9001, 9001, 0, "h5f7", ["Qxf7#"], "best", false),
  ];
  return [initialPosition(game, moves), ...results.filter((item) => moves.some((move) => move.ply === item.ply))];
}
