import { http, HttpResponse, passthrough } from "msw";
import { mockedDomains } from "./config";
import type { components } from "../api/schema";
import { games, job, positions, profile, puzzle, user } from "./fixtures";
import { MockPgnError, validateMockPgn } from "./pgn-rules";

const base = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const json = (value: Parameters<typeof HttpResponse.json>[0], status = 200) => HttpResponse.json(value, { status });
let mockSessionUser: components["schemas"]["User"] | null = user;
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
    if (!body.email || !body.email.includes("@")) return json({ error: { code: "INVALID_EMAIL", message: "Enter a valid email address.", request_id: "mock-request" } }, 422);
    if (!body.password || body.password.length < 8) return json({ error: { code: "INVALID_CREDENTIALS", message: "Password must contain at least 8 characters.", request_id: "mock-request" } }, 422);
    mockSessionUser = { ...user, email: body.email ?? user.email, display_name: body.display_name ?? user.display_name };
    return json({ user: mockSessionUser }, path.endsWith("register") ? 201 : 200);
  }
  if (path.endsWith("/auth/logout")) { mockSessionUser = null; return new HttpResponse(null, { status: 204 }); }
  if (path.endsWith("/auth/me")) return mockSessionUser ? json({ user: mockSessionUser }) : json({ error: { code: "UNAUTHENTICATED", message: "Sign in is required.", request_id: "mock-request" } }, 401);
  if (!mockSessionUser) return json({ error: { code: "UNAUTHENTICATED", message: "Sign in is required.", request_id: "mock-request" } }, 401);
  if (path.endsWith("/users/me") && request.method === "DELETE") { mockSessionUser = null; return new HttpResponse(null, { status: 204 }); }
  if (path.endsWith("/users/me/export") && request.method === "GET") return json({ user: mockSessionUser, games });
  if (path.endsWith("/users/me/export") && request.method === "DELETE") return new HttpResponse(null, { status: 204 });
  if (path.endsWith("/games") && request.method === "GET") return json({ items: games, pagination: { page: Number(url.searchParams.get("page") ?? 1), page_size: 20, total: games.length } });
  if (path.endsWith("/games/upload")) {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: { code: "INVALID_UPLOAD", message: "A PGN file is required.", request_id: "mock-request" } }, 422);
    if (file.size > 256 * 1024) return json({ error: { code: "FILE_TOO_LARGE", message: "PGN files must be 256 KB or smaller.", request_id: "mock-request" } }, 413);
    let text: string;
    try { text = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); }
    catch { return json({ error: { code: "INVALID_ENCODING", message: "PGN must be UTF-8.", request_id: "mock-request" } }, 422); }
    try {
      const pgn = validateMockPgn(text);
      const rawColor = form.get("user_color");
      const userColor = rawColor === "white" || rawColor === "black" ? rawColor : "unknown";
      return json({ ...games[0], pgn_text: pgn, user_color: userColor }, 201);
    } catch (error) {
      if (error instanceof MockPgnError) return json({ error: { code: error.code, message: error.message, request_id: "mock-request" } }, error.status);
      throw error;
    }
  }
  if (/\/games\/[^/]+\/analysis$/.test(path) && request.method === "GET") return json(positions);
  if (/\/games\/[^/]+\/analysis$/.test(path) && request.method === "POST") return json(job, 202);
  if (/\/analysis-jobs\/[^/]+\/retry$/.test(path)) return json({ ...job, status: "queued", progress: 0 }, 202);
  if (/\/analysis-jobs\/[^/]+\/cancel$/.test(path)) return json({ ...job, status: "cancelled" });
  if (/\/analysis-jobs\/[^/]+$/.test(path)) return json(job);
  if (path.endsWith("/explanations")) return json({ items: [], pagination: { page: 1, page_size: 20, total: 0 } });
  if (/\/explanations\/[^/]+\/retry$/.test(path)) return json({ id: "66666666-6666-4666-8666-666666666666", position_analysis_id: positions[0].id, model_name: "MOCK Coach", prompt_version: "mock-v1", explanation_json: { summary: "MOCK: center control." }, validation_status: "mock_valid" }, 202);
  if (path.endsWith("/coach/chat")) return json({ answer: "MOCK: e4 claims space in the center in this fixture position.", references: [positions[0].id], mock: true });
  if (path.endsWith("/historical-games/search")) return json([{ id: "77777777-7777-4777-8777-777777777777", source_name: "MOCK fixture dataset", source_ref: "mock:city-open-2026", white: "Leah Chen", black: "Sam Rivera", event: "City Open", played_at: "2026-10-19", round: "5", result: "1/2-1/2", pgn_ref: "mock:city-open-2026" }]);
  if (/\/historical-games\/[^/]+\/import$/.test(path)) return json(games[1], 201);
  if (path.endsWith("/puzzles/next")) return json(puzzle);
  if (path.endsWith("/puzzles/generate")) return json(puzzle, 202);
  if (/\/puzzles\/[^/]+\/hint$/.test(path)) return json({ hint: "MOCK hint: capture the undefended queen with your rook." });
  if (/\/puzzles\/[^/]+\/attempts$/.test(path)) {
    const body = await request.json() as { submitted_moves?: string[] };
    return json({ id: "88888888-8888-4888-8888-888888888888", puzzle_id: puzzle.id, submitted_moves: body.submitted_moves ?? [], is_correct: (body.submitted_moves ?? []).join() === "a6b6", hints_used: 0, duration_ms: 12000, attempted_at: "2026-11-11T08:00:00Z" }, 201);
  }
  if (path.endsWith("/learning/profile")) return json(profile);
  if (path.endsWith("/learning/recommendations")) return json([]);
  const game = path.match(/\/games\/([^/]+)$/);
  if (game) return json(games.find((item) => item.id === game[1]) ?? games[0]);
  return passthrough();
});
