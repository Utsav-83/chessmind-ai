import { http, HttpResponse, passthrough } from "msw";
import { mockedDomains } from "./config";
import type { components } from "../api/schema";
import { user } from "./fixtures";
import { practiceGames } from "./practice";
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
import { puzzleGenerationForGame, nextUnseen, nextPuzzleSequential, nextPuzzleForTheme, puzzleHint, submitAttempt, isLegalPuzzleSubmission } from "./puzzles";
import { MockPgnError, assertPgnSize, decodeUtf8, extractMoves, gameMetadata, validateMockPgn } from "./pgn-rules";
import { searchHistoricalGames, getCandidateById, isSourceUnavailable } from "./historical";
import { getLearningProfile, getLearningRecommendations } from "./learning";
import {
  listIntegrationsMock,
  connectIntegrationAccountMock,
  getIntegrationAccountMock,
  deleteIntegrationAccountMock,
  syncIntegrationAccountMock,
  listIntegrationGamesMock,
  MockIntegrationError,
} from "./integrations";

const json = (value: Parameters<typeof HttpResponse.json>[0], status = 200) => HttpResponse.json(value, { status });

let mockSessionUser: components["schemas"]["User"] | null = user;
let uploadedGames: components["schemas"]["Game"][] = [];
// Register/login parity with the real backend (approved contract request
// 2026-11-18): duplicate register -> 409, bad login -> 401, 6th failed
// login within the window -> 429. Reset on page reload, like a fresh DB.
const registeredEmails = new Map<string, string>();
const loginAttempts = new Map<string, number>();
const LOGIN_MAX_ATTEMPTS = 5;

function allGames(): components["schemas"]["Game"][] {
  const owner = mockSessionUser?.id;
  if (!owner) return [];
  return [...uploadedGames, ...practiceGames].filter((game) => game.user_id === owner);
}

// Export items are the backend's export_user_data shape: no user_id,
// source_url, moves or mock flag (UserExport items are additionalProperties:false).
function exportGame(game: components["schemas"]["Game"]) {
  const { id, source_type, source_name, players, event, played_at, round, result, user_color, pgn_text, created_at } = game;
  return { id, source_type, source_name, players, event, played_at, round, result, user_color, pgn_text, created_at };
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

function errorJson(code: string, message: string, status: number, headers?: Record<string, string>) {
  return HttpResponse.json({ error: { code, message, request_id: "mock-request" } }, { status, headers });
}

// In real mode (games unmocked), game references must resolve against the
// real backend: uploads go there, so the in-memory mock store is empty.
async function resolveGame(
  id: string,
  request: Request,
): Promise<components["schemas"]["Game"] | null> {
  if (mockedDomains.includes("games")) {
    return allGames().find((item) => item.id === id) ?? null;
  }
  try {
    const origin = new URL(request.url).origin;
    const response = await fetch(`${origin}/api/v1/games/${id}`, { credentials: "include" });
    if (!response.ok) return null;
    return (await response.json()) as components["schemas"]["Game"];
  } catch {
    return null;
  }
}

// Test-only header to force 401 for testing auth redirects
const FORCE_401_HEADER = "x-test-force-401";

function domainFor(path: string): string {
  if (/\/auth\/|\/users\/me/.test(path)) return "auth";
  if (/historical-games/.test(path)) return "historical";
  if (/analysis-jobs|\/analysis/.test(path)) return "analysis";
  if (/explanations/.test(path)) return "explanations";
  if (/coach/.test(path)) return "coach";
  if (/puzzles/.test(path)) return "puzzles";
  if (/learning/.test(path)) return "learning";
  if (/integrations/.test(path)) return "integrations";
  if (/games/.test(path)) return "games";
  return "";
}

// Host-agnostic so mock mode works whether the page targets localhost:8000
// (NEXT_PUBLIC_API_URL default) or 127.0.0.1:8000 (real-mode flip value).
export const mockHandler = http.all("*/api/v1/*", async ({ request }) => {
  const force401 = request.headers.get(FORCE_401_HEADER) === "1";
  const url = new URL(request.url);
  if (url.pathname.endsWith("/health")) return mockedDomains.length ? json({ status: "ok", database: "mock", worker_heartbeat_age_seconds: 3 }) : passthrough();
  if (!mockedDomains.includes(domainFor(url.pathname) as never)) return passthrough();
  const path = url.pathname;
  if (path.endsWith("/auth/register") || path.endsWith("/auth/login")) {
    const body = await request.json() as { email?: string; password?: string; display_name?: string };
    if (!body.email || !body.email.includes("@")) return errorJson("INVALID_EMAIL", "Enter a valid email address.", 422);
    if (!body.password || body.password.length < 8) return errorJson("INVALID_CREDENTIALS", "Password must contain at least 8 characters.", 422);
    const email = body.email.toLowerCase();
    if (path.endsWith("/auth/register")) {
      if (registeredEmails.has(email)) return errorJson("INVALID_EMAIL", "Email already registered", 409);
      registeredEmails.set(email, body.password);
    } else {
      const attempts = loginAttempts.get(email) ?? 0;
      if (attempts >= LOGIN_MAX_ATTEMPTS) return errorJson("INVALID_CREDENTIALS", "Too many login attempts. Please try again later.", 429);
      loginAttempts.set(email, attempts + 1);
      if (registeredEmails.get(email) !== body.password) return errorJson("INVALID_CREDENTIALS", "Invalid email or password", 401);
      loginAttempts.delete(email);
    }
    mockSessionUser = { ...user, id: crypto.randomUUID(), email: body.email, display_name: body.display_name ?? user.display_name };
    return json({ user: mockSessionUser }, path.endsWith("register") ? 201 : 200);
  }
  if (path.endsWith("/auth/logout")) { mockSessionUser = null; return new HttpResponse(null, { status: 204 }); }
  if (path.endsWith("/auth/me")) {
    if (force401) return errorJson("UNAUTHENTICATED", "Sign in is required.", 401);
    return mockSessionUser ? json({ user: mockSessionUser }) : errorJson("UNAUTHENTICATED", "Sign in is required.", 401);
  }
  if (!mockSessionUser || force401) return errorJson("UNAUTHENTICATED", "Sign in is required.", 401);
  if (path.endsWith("/users/me") && request.method === "DELETE") { mockSessionUser = null; return new HttpResponse(null, { status: 204 }); }
  if (path.endsWith("/users/me/export") && request.method === "GET") {
    return json({ user: mockSessionUser, games: allGames().map(exportGame), analyses: [], puzzle_attempts: [] });
  }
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
    const found = await resolveGame(analysisGet[1], request);
    if (!found) return errorJson("NOT_FOUND", "Game not found.", 404);
    if (!hasCompletedAnalysis(found.id)) return json([]);
    return json(positionsForGame(found));
  }
  const analysisPost = path.match(/\/games\/([^/]+)\/analysis$/);
  if (analysisPost && request.method === "POST") {
    const found = await resolveGame(analysisPost[1], request);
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
    const found = await resolveGame(explanationsList[1], request);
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
    if (!ownerGame || !(await resolveGame(ownerGame, request))) return errorJson("NOT_FOUND", "Explanation not found.", 404);
    const explanation = retryExplanationById(explanationRetry[1]);
    return explanation ? json(explanation, 202) : errorJson("NOT_FOUND", "Explanation not found.", 404);
  }
  if (path.endsWith("/coach/chat") && request.method === "POST") {
    const body = await request.json() as { game_id?: string; message?: string };
    if (!body.message) return errorJson("INVALID_REQUEST", "message is required.", 422);
    if (body.game_id && !(await resolveGame(body.game_id, request))) return errorJson("NOT_FOUND", "Game not found.", 404);
    return json(coachReply(body.game_id ?? "", body.message));
  }
  // Historical games search
  if (path.endsWith("/historical-games/search") && request.method === "POST") {
    if (isSourceUnavailable()) {
      return errorJson("SOURCE_UNAVAILABLE", "Historical source is currently unavailable. Please upload a PGN instead.", 503);
    }
    const body = await request.json() as {
      white: string;
      black: string;
      event?: string;
      year?: number;
      played_at?: string;
      round?: string;
      result?: string;
      color?: "white" | "black";
    };
    if (!body.white || !body.black) {
      return errorJson("INVALID_REQUEST", "white and black player names are required.", 422);
    }
    const { white, black, ...filters } = body;
    const results = searchHistoricalGames(white, black, filters);
    return json(results);
  }
  // Historical game import
  const importMatch = path.match(/\/historical-games\/([^/]+)\/import$/);
  if (importMatch && request.method === "POST") {
    if (isSourceUnavailable()) {
      return errorJson("SOURCE_UNAVAILABLE", "Historical source is currently unavailable. Please upload a PGN instead.", 503);
    }
    const candidateId = importMatch[1];
    const candidate = getCandidateById(candidateId);
    if (!candidate) {
      return errorJson("NOT_FOUND", "Historical game candidate not found.", 404);
    }
    // Create mock imported game directly to avoid module caching issues
    const dateStr = candidate.played_at ? candidate.played_at.replace(/-/g, ".") : "2026.01.01";
    const pgnText = `[Event "${candidate.event ?? "Historical Game"}"]
[Site "MOCK"]
[Date "${dateStr}"]
[Round "${candidate.round ?? "1"}"]
[White "${candidate.white}"]
[Black "${candidate.black}"]
[Result "${candidate.result ?? "*"}"]

1. e4 e5 *`;
    if (!mockedDomains.includes("games")) {
      const origin = new URL(request.url).origin;
      const form = new FormData();
      form.append("file", new File([pgnText], "historical.pgn", { type: "application/x-chess-pgn" }));
      form.append("user_color", "unknown");
      const response = await fetch(`${origin}/api/v1/games/upload`, {
        method: "POST",
        body: form,
        credentials: "include",
      });
      const bodyText = await response.text();
      return new HttpResponse(bodyText, {
        status: response.status,
        headers: { "Content-Type": "application/json" },
      });
    }
    let moves: ReturnType<typeof extractMoves> = [];
    try {
      validateMockPgn(pgnText);
      moves = extractMoves(pgnText);
    } catch {
      moves = [];
    }
    const imported: components["schemas"]["Game"] = {
      id: crypto.randomUUID(),
      user_id: mockSessionUser.id,
      source_type: "historical",
      source_name: candidate.source_name,
      source_url: null,
      players: { white: candidate.white, black: candidate.black },
      event: candidate.event,
      played_at: candidate.played_at,
      round: candidate.round,
      result: candidate.result,
      user_color: "unknown",
      pgn_text: pgnText,
      moves,
      created_at: new Date().toISOString(),
    };
    uploadedGames = [imported, ...uploadedGames];
    return json(imported, 201);
  }
  if (path.endsWith("/puzzles/next")) {
    const theme = url.searchParams.get("theme");
    const history=request.headers.get("x-practice-history");
    if(history){
      const fresh=nextUnseen(history.split(","),theme);
      if(fresh)return json(fresh);
    }
    if (theme) {
      const puzzle = nextPuzzleForTheme(theme);
      return puzzle ? json(puzzle) : errorJson("NOT_FOUND", "No verified mock puzzle matches this theme.", 404);
    }
    return json(nextPuzzleSequential());
  }
  const generateMatch = path.match(/\/games\/([^/]+)\/puzzles\/generate$/);
  if (generateMatch && request.method === "POST") {
    const found = await resolveGame(generateMatch[1], request);
    if (!found) return errorJson("NOT_FOUND", "Game not found.", 404);
    return json(puzzleGenerationForGame(found.id, mockSessionUser?.id ?? ""), 202);
  }
  const hintMatch = path.match(/\/puzzles\/([^/]+)\/hint$/);
  if (hintMatch && request.method === "POST") {
    let submittedMoves: string[] = [];
    try {
      const body = await request.json() as { submitted_moves?: string[] };
      submittedMoves = Array.isArray(body.submitted_moves) ? body.submitted_moves : [];
    } catch {
      submittedMoves = [];
    }
    const hint = puzzleHint(hintMatch[1], submittedMoves);
    return hint ? json(hint) : errorJson("NOT_FOUND", "Puzzle not found.", 404);
  }
  const attemptMatch = path.match(/\/puzzles\/([^/]+)\/attempts$/);
  if (attemptMatch && request.method === "POST") {
    const body = await request.json() as { submitted_moves?: string[]; hints_used?: number; duration_ms?: number; give_up?: boolean };
      if (!body.give_up && !isLegalPuzzleSubmission(attemptMatch[1], body.submitted_moves ?? [])) {
        return errorJson("INVALID_MOVE", "Submitted move is illegal.", 422);
      }
    const result = submitAttempt(attemptMatch[1], body);
    return result ? json(result.attempt, 201) : errorJson("NOT_FOUND", "Puzzle not found.", 404);
  }
  if (path.endsWith("/learning/profile")) return json(getLearningProfile());
  if (path.endsWith("/learning/recommendations")) return json(getLearningRecommendations());

  // Integrations handlers
  if (path === "/integrations/accounts" && request.method === "GET") {
    return json(listIntegrationsMock());
  }
  if (path === "/integrations/accounts" && request.method === "POST") {
    if (!mockSessionUser) return errorJson("UNAUTHENTICATED", "Sign in is required.", 401);
    const body = await request.json() as { platform?: string; username?: string };
    const platformRaw = body.platform;
    if (!platformRaw || !["chess_com", "lichess"].includes(platformRaw)) {
      return errorJson("INVALID_USERNAME", "Platform must be chess_com or lichess.", 422);
    }
    const platform = platformRaw as "chess_com" | "lichess";
    if (!body.username) return errorJson("INVALID_USERNAME", "Username is required.", 422);
    try {
      const account = connectIntegrationAccountMock(platform, body.username);
      return json(account, 201);
    } catch (error) {
      if (error instanceof MockIntegrationError) return errorJson(error.code, error.message, error.status, error.headers);
      throw error;
    }
  }
  const accountIdMatch = path.match(/\/integrations\/accounts\/([^/]+)$/);
  if (accountIdMatch && request.method === "GET") {
    const account = getIntegrationAccountMock(accountIdMatch[1]);
    if (!account) return errorJson("NOT_FOUND", "Account not found.", 404);
    return json(account);
  }
  if (accountIdMatch && request.method === "DELETE") {
    const url = new URL(request.url);
    const deleteGames = url.searchParams.get("delete_games") === "true";
    try {
      deleteIntegrationAccountMock(accountIdMatch[1], deleteGames);
      return new HttpResponse(null, { status: 204 });
    } catch (error) {
      if (error instanceof MockIntegrationError) return errorJson(error.code, error.message, error.status, error.headers);
      throw error;
    }
  }
  const syncMatch = path.match(/\/integrations\/accounts\/([^/]+)\/sync$/);
  if (syncMatch && request.method === "POST") {
    if (!mockSessionUser) return errorJson("UNAUTHENTICATED", "Sign in is required.", 401);
    const body = await request.json() as { max_games?: number; since?: string; until?: string; filters?: { time_class?: string; rated?: boolean } };
    try {
      const job = syncIntegrationAccountMock(syncMatch[1], body, mockSessionUser.id);
      return json(job, 202);
    } catch (error) {
      if (error instanceof MockIntegrationError) return errorJson(error.code, error.message, error.status, error.headers);
      throw error;
    }
  }
  const gamesListMatch = path.match(/\/integrations\/accounts\/([^/]+)\/games$/);
  if (gamesListMatch && request.method === "GET") {
    if (!getIntegrationAccountMock(gamesListMatch[1])) {
      return errorJson("NOT_FOUND", "Account not found.", 404);
    }
    const url = new URL(request.url);
    const page = parseInt(url.searchParams.get("page") ?? "1", 10);
    const pageSize = Math.min(parseInt(url.searchParams.get("page_size") ?? "20", 10), 100);
    const time_class = url.searchParams.get("time_class") ?? undefined;
    const resultParam = url.searchParams.get("result") ?? undefined;
    const colour = url.searchParams.get("colour") ?? undefined;
    const rated = url.searchParams.get("rated") !== null ? url.searchParams.get("rated") === "true" : undefined;
    const since = url.searchParams.get("since") ?? undefined;
    const until = url.searchParams.get("until") ?? undefined;
    const sort = url.searchParams.get("sort") ?? "played_at_desc";
    const gamesResult = listIntegrationGamesMock(gamesListMatch[1], page, pageSize, { time_class, result: resultParam, colour, rated, since, until, sort });
    return json(gamesResult);
  }

  const game = path.match(/\/games\/([^/]+)$/);
  if (game) {
    const found = allGames().find((item) => item.id === game[1]);
    if (!found) return errorJson("NOT_FOUND", "Game not found.", 404);
    return json(withMoves(found));
  }
  return passthrough();
});
