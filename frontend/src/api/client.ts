export const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

// Paths that should not trigger a redirect on 401 (to avoid redirect loops)
const NO_REDIRECT_PATHS = new Set([
  "/api/v1/auth/me",
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/logout",
]);

// Page paths where we should not redirect on 401 (already on auth pages)
const NO_REDIRECT_PAGE_PATHS = new Set(["/login", "/register"]);

// sessionStorage key for tracking if user was previously signed in
const SIGNED_IN_MARKER = "chessmind_was_signed_in";

// Prevents concurrent 401 responses from triggering multiple redirects
let redirecting = false;

async function request(path: string, init: RequestInit): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, credentials: "include", headers });
  if (!response.ok) {
    if (response.status === 401 && !NO_REDIRECT_PATHS.has(path) && !redirecting) {
      // Check if user was previously signed in (via marker)
      const wasSignedIn = typeof window !== "undefined" && window.sessionStorage.getItem(SIGNED_IN_MARKER) === "1";
      // Do not redirect if already on login or register page
      if (typeof window !== "undefined" && !NO_REDIRECT_PAGE_PATHS.has(window.location.pathname)) {
        redirecting = true;
        if (wasSignedIn) {
          window.sessionStorage.removeItem(SIGNED_IN_MARKER);
          window.location.href = "/login?expired=1";
        } else {
          window.location.href = "/login";
        }
      }
    }
    let message = `API request failed (${response.status})`;
    let code = "UNKNOWN";
    try {
      const body = (await response.json()) as { error?: { code?: string; message?: string } };
      if (body?.error?.message) message = body.error.message;
      if (body?.error?.code) code = body.error.code;
    } catch {
      // keep fallback message when body is not JSON
    }
    throw new ApiError(response.status, code, message);
  }
  // Set marker on successful auth responses
  if (typeof window !== "undefined" && (path === "/api/v1/auth/login" || path === "/api/v1/auth/register" || path === "/api/v1/auth/me")) {
    if (response.ok) {
      window.sessionStorage.setItem(SIGNED_IN_MARKER, "1");
    }
  }
  // Clear marker on logout
  if (typeof window !== "undefined" && path === "/api/v1/auth/logout" && response.ok) {
    window.sessionStorage.removeItem(SIGNED_IN_MARKER);
  }
  return response;
}

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await request(path, init);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

// Only public profile and game requests. Never forward a ChessMind cookie or bearer token.
export function publicPlayerRequest(platform: "chess_com" | "lichess", username: string, stats = false) {
  const name = encodeURIComponent(username.toLowerCase());
  const url = platform === "lichess"
    ? "https://lichess.org/api/user/" + name
    : "https://api.chess.com/pub/player/" + name + (stats ? "/stats" : "");
  return publicRequest(url, "application/json", 10000);
}

export function publicArchiveRequest(platform: "lichess" | "chess_com", username: string, cursor: string, moveLimit = 0) {
  const name = encodeURIComponent(username);
  if (platform === "lichess") {
    const query = new URLSearchParams({max:String(moveLimit || 300), opening:"true", moves:String(moveLimit>0), sort:"dateDesc"});
    if (cursor) query.set("until", cursor);
    return publicRequest("https://lichess.org/api/games/user/"+name+"?"+query, "application/x-ndjson", 90000);
  }
  if (cursor && !/^\d{4}\/(0[1-9]|1[0-2])$/.test(cursor)) throw Error("Invalid month");
  return publicRequest("https://api.chess.com/pub/player/"+name+"/games/"+(cursor || "archives"), "application/json", 120000);
}

function publicRequest(url:string, accept:string, timeout:number) {
  return fetch(url, {
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(timeout),
    headers: {
      Accept: accept,
      "User-Agent": "ChessMindAI/1.0 (+https://github.com/Utsav-83/chessmind-ai)",
    },
  });
}

type CoachReply = {answer: string; references?: string[]; insufficient_evidence?: boolean};

export async function streamCoach(gameId:string, message:string, update:(text:string)=>void):Promise<CoachReply> {
  const response = await request("/api/v1/coach/chat", {
    method:"POST", body:JSON.stringify({game_id:gameId,message,stream:true}),
  });
  const interrupted = new Error("Coach reply interrupted. Please retry.");
  const invalid = new Error("The coach sent an invalid response. Please retry.");
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  if (!reader) throw interrupted;
  let buffer = "";
  let answer = "";
  let event = "";
  function line(text:string):CoachReply | undefined {
    if (!text) { event=""; return; }
    if (text.startsWith("event:")) { event=text.slice(6).trim(); return; }
    if (!text.startsWith("data:")) return;
    const raw=text.slice(5).trim();
    if (raw==="[DONE]") {
      if (!answer) throw interrupted;
      return {answer};
    }
    let data;
    try { data=JSON.parse(raw); } catch { throw invalid; }
    if (event==="error" || data?.type==="error") {
      const reason=data?.message ?? data?.payload?.message ?? data?.content ?? data;
      throw new Error(typeof reason==="string" && reason ? reason : "Coach could not answer.");
    }
    if (data?.type==="delta" && typeof data.content==="string") {
      answer+=data.content;
      update(answer);
      return;
    }
    if (data?.type==="done" && typeof data.payload?.answer==="string") {
      const {references}=data.payload;
      if (references!=null && !Array.isArray(references)) throw invalid;
      return data.payload;
    }
    throw invalid;
  }
  try {
    while (true) {
      const {value,done}=await reader.read();
      const lines=(buffer+decoder.decode(value,{stream:!done})).split(/\r?\n/);
      buffer=done ? "" : lines.pop() ?? "";
      for (const text of lines) {
        const reply=line(text);
        if (reply) return reply;
      }
      if (done) throw interrupted;
    }
  } finally {
    void reader.cancel().catch(()=>{ /* A failed stream is already closed. */ });
    reader.releaseLock();
  }
}
