import { http, HttpResponse, passthrough } from "msw";
import { mockedDomains } from "./config";
import type { components } from "../api/schema";
import { games, profile, user } from "./fixtures";
import {
  cancelAnalysisJob,
  hasCompletedAnalysis,
  jobOwner,
  positionsForGame,
  retryAnalysisJob,
  startAnalysisJob,
  tickAnalysisJob,
} from "./analysis";
import { coachReply, explanationGameId, explanationsForGame, retryExplanationById } from "./explanations";
import { generatedPuzzleForGame, nextPuzzleSequential, puzzleHint, submitAttempt } from "./puzzles";
import { MockPgnError, assertPgnSize, decodeUtf8, extractMoves, gameMetadata, validateMockPgn } from "./pgn-rules";

const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const json = (value: Parameters<typeof HttpResponse.json>[0], status = 200) => HttpResponse.json(value, { status });

let mockSessionUser: components["schemas"]["User"] | null = user;
let uploadedGames: components["schemas"]["Game"][] = [];

function allGames(): components["schemas"]["Game"][] {
  const owner = mockSessionUser?.id;
  if (!owner) return [];
  return [...uploadedGames, ...games].filter((game) => game.user_id === owner);
}

function readInt(raw: string | null, fallback: number, min: number, max: number): number {
  const parsed = Number(raw ?? fallback);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(parsed)));
}

function withMoves(game: components["schemas"]["Game"]): components["schemas"]["Game"] {
  if (game.moves) return game;
  try {
    return { ...game, moves: extractMoves(game.pgn_text) };
  } catch {
    return game;
  }
}

function errorJson(code: string, message: string, status: number) {
  return json({ error: { code, message, request_id: "mock-request" } }, status);
}

function domainFor(path: string): string {
  if (/\/auth\/|\/users\/me/.test(path)) return "auth";
  if (/historical-games/.test(path)) return "historical";
  if (/analysis-jobs|\/analysis/.test(path)) return "analysis";
  if (/explanations/.test(path)) return "explanations";
  if (/coach/.test(path)) return "coach";
  if (/puzzles/.test(path)) return "puzzles";
  if (/learning/.test(path)) return "learning";
  if (/games/.test(path)) return "games";
  return "";
}

export const mockHandler = http.all(`${base}/api/v1/*`, async ({ request }) => {
  const url = new URL(request.url);
  if (url.pathname.endsWith("/health")) return mockedDomains.length ? json({ status: "ok", database: "mock", worker_heartbeat_age_seconds: 3 }) : passthrough();
  if (!mockedDomains.includes(domainFor(url.pathname) as never)) return passthrough();
  const path = url.pathname;
  if (path.endsWith("/auth/register") || path.endsWith("/auth/login")) {
    const body = await request.json() as { email?: string; password?: string; display_name?: string };
    if (!body.email || !body.email.includes("@")) return errorJson("INVALID_EMAIL", "Enter a valid email address.", 422);
    if (!body.password || body.password.length < 8) return errorJson("INVALID_CREDENTIALS", "Password must contain at least 8 characters.", 422);
    mockSessionUser = { ...user, id: crypto.randomUUID(), email: body.email, display_name: body.display_name ?? user.display_name };
    return json({ user: mockSessionUser }, path.endsWith("register") ? 201 : 200);
  }
  if (path.endsWith("/auth/logout")) { mockSessionUser = null; return new HttpResponse(null, { status: 204 }); }
  if (path.endsWith("/auth/me")) {
    return mockSessionUser ? json({ user: mockSessionUser }) : errorJson("UNAUTHENTICATED", "Sign in is required.", 401);
  }
  if (!mockSessionUser) return errorJson("UNAUTHENTICATED", "Sign in is required.", 401);
  if (path.endsWith("/users/me") && request.method === "DELETE") { mockSessionUser = null; return new HttpResponse(null, { status: 204 }); }
  if (path.endsWith("/users/me/export") && request.method === "GET") return json({ user: mockSessionUser, games: allGames() });
  if (path.endsWith("/users/me/export") && request.method === "DELETE") return new HttpResponse(null, { status: 204 });
  if (path.endsWith("/games") && request.method === "GET") {
    const all = allGames();
    const page = readInt(url.searchParams.get("page"), 1, 1, Number.MAX_SAFE_INTEGER);
    const pageSize = readInt(url.searchParams.get("page_size"), 20, 1, 100);
    const items = all.slice((page - 1) * pageSize, page * pageSize);
    return json({ items, pagination: { page, page_size: pageSize, total: all.length } });
  }
  if (path.endsWith("/games/upload")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return errorJson("INVALID_UPLOAD", "A PGN file is required.", 422);
    try {
      assertPgnSize(file.size);
      const text = decodeUtf8(await file.arrayBuffer());
      const pgn = validateMockPgn(text);
      const moves = extractMoves(pgn);
      const meta = gameMetadata(pgn);
      const rawColor = form.get("user_color");
      const userColor = rawColor === "white" || rawColor === "black" ? rawColor : "unknown";
      const created: components["schemas"]["Game"] = {
        id: crypto.randomUUID(),
        user_id: mockSessionUser.id,
        source_type: "upload",
        source_name: null,
        source_url: null,
        players: meta.players,
        event: meta.event,
        played_at: meta.played_at,
        round: meta.round,
        result: meta.result,
        user_color: userColor,
        pgn_text: pgn,
        moves,
        created_at: new Date().toISOString(),
      };
      uploadedGames = [created, ...uploadedGames];
      return json(created, 201);
    } catch (error) {
      if (error instanceof MockPgnError) return errorJson(error.code, error.message, error.status);
      throw error;
    }
  }
  const analysisGet = path.match(/\/games\/([^/]+)\/analysis$/);
  if (analysisGet && request.method === "GET") {
    const found = allGames().find((item) => item.id === analysisGet[1]);
    if (!found) return errorJson("NOT_FOUND", "Game not found.", 404);
    if (!hasCompletedAnalysis(found.id)) return json([]);
    return json(positionsForGame(found));
  }
  const analysisPost = path.match(/\/games\/([^/]+)\/analysis$/);
  if (analysisPost && request.method === "POST") {
    const found = allGames().find((item) => item.id === analysisPost[1]);
    if (!found) return errorJson("NOT_FOUND", "Game not found.", 404);
    return json(startAnalysisJob(found, mockSessionUser.id), 202);
  }
  const jobId = path.match(/\/analysis-jobs\/([^/]+)(?:\/retry|\/cancel)?$/)?.[1];
  if (jobId && path.endsWith("/retry")) {
    if (jobOwner(jobId) !== mockSessionUser.id) return errorJson("NOT_FOUND", "Job not found.", 404);
    const job = retryAnalysisJob(jobId);
    return job ? json(job, 202) : errorJson("NOT_FOUND", "Job not found.", 404);
  }
  if (jobId && path.endsWith("/cancel")) {
    if (jobOwner(jobId) !== mockSessionUser.id) return errorJson("NOT_FOUND", "Job not found.", 404);
    const job = cancelAnalysisJob(jobId);
    return job ? json(job) : errorJson("NOT_FOUND", "Job not found.", 404);
  }
  if (jobId && request.method === "GET" && /\/analysis-jobs\/[^/]+$/.test(path)) {
    if (jobOwner(jobId) !== mockSessionUser.id) return errorJson("NOT_FOUND", "Job not found.", 404);
    const job = tickAnalysisJob(jobId);
    return job ? json(job) : errorJson("NOT_FOUND", "Job not found.", 404);
  }
  const explanationsList = path.match(/\/games\/([^/]+)\/explanations$/);
  if (explanationsList && request.method === "GET") {
    const found = allGames().find((item) => item.id === explanationsList[1]);
    if (!found) return errorJson("NOT_FOUND", "Game not found.", 404);
    const all = explanationsForGame(found);
    const page = readInt(url.searchParams.get("page"), 1, 1, Number.MAX_SAFE_INTEGER);
    const pageSize = readInt(url.searchParams.get("page_size"), 20, 1, 100);
    const items = all.slice((page - 1) * pageSize, page * pageSize);
    return json({ items, pagination: { page, page_size: pageSize, total: all.length } });
  }
  const explanationRetry = path.match(/\/explanations\/([^/]+)\/retry$/);
  if (explanationRetry && request.method === "POST") {
    const ownerGame = explanationGameId(explanationRetry[1]);
    if (!ownerGame || !allGames().some((item) => item.id === ownerGame)) return errorJson("NOT_FOUND", "Explanation not found.", 404);
    const explanation = retryExplanationById(explanationRetry[1]);
    return explanation ? json(explanation, 202) : errorJson("NOT_FOUND", "Explanation not found.", 404);
  }
  if (path.endsWith("/coach/chat") && request.method === "POST") {
    const body = await request.json() as { game_id?: string; message?: string };
    if (!body.message) return errorJson("INVALID_REQUEST", "message is required.", 422);
    if (body.game_id && !allGames().some((item) => item.id === body.game_id)) return errorJson("NOT_FOUND", "Game not found.", 404);
    return json(coachReply(body.game_id ?? "", body.message));
  }
  if (path.endsWith("/historical-games/search")) return json([{ id: "77777777-7777-4777-8777-777777777777", source_name: "MOCK fixture dataset", source_ref: "mock:city-open-2026", white: "Leah Chen", black: "Sam Rivera", event: "City Open", played_at: "2026-10-19", round: "5", result: "1/2-1/2", pgn_ref: "mock:city-open-2026" }]);
  if (/\/historical-games\/[^/]+\/import$/.test(path)) {
    const imported: components["schemas"]["Game"] = {
      ...games[1],
      id: crypto.randomUUID(),
      user_id: mockSessionUser.id,
      created_at: new Date().toISOString(),
    };
    uploadedGames = [imported, ...uploadedGames];
    return json(imported, 201);
  }
  if (path.endsWith("/puzzles/next")) {
    return json(nextPuzzleSequential());
  }
  const generateMatch = path.match(/\/games\/([^/]+)\/puzzles\/generate$/);
  if (generateMatch && request.method === "POST") {
    const found = allGames().find((item) => item.id === generateMatch[1]);
    if (!found) return errorJson("NOT_FOUND", "Game not found.", 404);
    return json(generatedPuzzleForGame(found.id), 202);
  }
  const hintMatch = path.match(/\/puzzles\/([^/]+)\/hint$/);
  if (hintMatch && request.method === "POST") {
    const hint = puzzleHint(hintMatch[1]);
    return hint ? json(hint) : errorJson("NOT_FOUND", "Puzzle not found.", 404);
  }
  const attemptMatch = path.match(/\/puzzles\/([^/]+)\/attempts$/);
  if (attemptMatch && request.method === "POST") {
    const body = await request.json() as { submitted_moves?: string[]; hints_used?: number; duration_ms?: number; give_up?: boolean };
    const result = submitAttempt(attemptMatch[1], body);
    return result ? json(result.attempt, 201) : errorJson("NOT_FOUND", "Puzzle not found.", 404);
  }
  if (path.endsWith("/learning/profile")) return json(profile);
  if (path.endsWith("/learning/recommendations")) return json([]);
  const game = path.match(/\/games\/([^/]+)$/);
  if (game) {
    const found = allGames().find((item) => item.id === game[1]);
    if (!found) return errorJson("NOT_FOUND", "Game not found.", 404);
    return json(withMoves(found));
  }
  return passthrough();
});
