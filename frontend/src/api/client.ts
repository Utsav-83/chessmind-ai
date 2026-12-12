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

export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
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
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

// Only public profile requests. Never forward a ChessMind cookie or bearer token.
export function publicPlayerRequest(platform: "chess_com" | "lichess", username: string, stats = false) {
  const name = encodeURIComponent(username.toLowerCase());
  const url = platform === "lichess"
    ? "https://lichess.org/api/user/" + name
    : "https://api.chess.com/pub/player/" + name + (stats ? "/stats" : "");
  return fetch(url, {
    credentials: "omit",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
    headers: {
      Accept: "application/json",
      "User-Agent": "ChessMindAI/1.0 (+https://github.com/Utsav-83/chessmind-ai)",
    },
  });
}
