// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";

const SIGNED_IN_MARKER = "chessmind_was_signed_in";
const API_BASE_URL = "http://localhost:8000";

function setupDom(pathname = "/games") {
  const location = { pathname, href: "" };
  Object.defineProperty(window, "location", {
    value: location,
    writable: true,
    configurable: true,
  });
  Object.defineProperty(window, "sessionStorage", {
    value: {
      getItem: vi.fn((key: string) => (key === SIGNED_IN_MARKER ? "1" : null)),
      setItem: vi.fn(),
      removeItem: vi.fn(),
      clear: vi.fn(),
    },
    writable: true,
    configurable: true,
  });
  return location;
}

function makeFetch(status: number, body: object = { error: { code: "UNAUTHENTICATED", message: "Sign in is required." } }) {
  return vi.fn().mockResolvedValue({
    ok: false,
    status,
    json: vi.fn().mockResolvedValue(body),
  });
}

function makeFetchOk(body: object = {}) {
  return vi.fn().mockResolvedValue({
    ok: true,
    status: 200,
    json: vi.fn().mockResolvedValue(body),
  });
}

describe("api() 401 redirect behavior", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal("fetch", vi.fn());
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("1. 401 on /api/v1/games with marker set and pathname /games -> href becomes /login?expired=1 and marker removed", async () => {
    const location = setupDom("/games");
    const fetchMock = makeFetch(401);
    vi.stubGlobal("fetch", fetchMock);

    const { api, ApiError } = await import("./client.ts");
    await expect(api("/api/v1/games")).rejects.toBeInstanceOf(ApiError);

    expect(location.href).toBe("/login?expired=1");
    expect(sessionStorage.removeItem).toHaveBeenCalledWith(SIGNED_IN_MARKER);
  });

  it("2. 401 on /api/v1/games with no marker and pathname /games -> href /login", async () => {
    const location = setupDom("/games");
    Object.defineProperty(window, "sessionStorage", {
      value: {
        getItem: vi.fn((key: string) => (key === SIGNED_IN_MARKER ? null : null)),
        setItem: vi.fn(),
        removeItem: vi.fn(),
        clear: vi.fn(),
      },
      writable: true,
      configurable: true,
    });
    const fetchMock = makeFetch(401);
    vi.stubGlobal("fetch", fetchMock);

    const { api, ApiError } = await import("./client.ts");
    await expect(api("/api/v1/games")).rejects.toBeInstanceOf(ApiError);

    expect(location.href).toBe("/login");
    expect(sessionStorage.removeItem).not.toHaveBeenCalled();
  });

  it("3. 401 on /api/v1/auth/login with marker set, pathname /login -> href unchanged", async () => {
    const location = setupDom("/login");
    const fetchMock = makeFetch(401);
    vi.stubGlobal("fetch", fetchMock);

    const { api, ApiError } = await import("./client.ts");
    await expect(api("/api/v1/auth/login", { method: "POST" })).rejects.toBeInstanceOf(ApiError);

    expect(location.href).toBe("");
    expect(sessionStorage.removeItem).not.toHaveBeenCalled();
  });

  it("4. 401 on /api/v1/auth/me, /api/v1/auth/register, /api/v1/auth/logout -> href unchanged", async () => {
    for (const path of ["/api/v1/auth/me", "/api/v1/auth/register", "/api/v1/auth/logout"]) {
      const location = setupDom("/games");
      const fetchMock = makeFetch(401);
      vi.stubGlobal("fetch", fetchMock);

      const { api, ApiError } = await import("./client.ts");
      await expect(api(path)).rejects.toBeInstanceOf(ApiError);

      expect(location.href).toBe("");
    }
  });

  it("5. 401 on /api/v1/games while pathname is /login -> href unchanged", async () => {
    const location = setupDom("/login");
    const fetchMock = makeFetch(401);
    vi.stubGlobal("fetch", fetchMock);

    const { api, ApiError } = await import("./client.ts");
    await expect(api("/api/v1/games")).rejects.toBeInstanceOf(ApiError);

    expect(location.href).toBe("");
  });

  it("6. Two concurrent 401s on /api/v1/games with marker set -> href is /login?expired=1 (second does not override)", async () => {
    const location = setupDom("/games");
    const fetchMock = makeFetch(401);
    vi.stubGlobal("fetch", fetchMock);

    const { api, ApiError } = await import("./client.ts");
    const p1 = api("/api/v1/games").catch(() => {});
    const p2 = api("/api/v1/games").catch(() => {});
    await Promise.all([p1, p2]);

    expect(location.href).toBe("/login?expired=1");
    expect(sessionStorage.removeItem).toHaveBeenCalledTimes(1);
  });

  it("7. Successful /api/v1/auth/me sets the marker; successful /api/v1/auth/logout clears it", async () => {
    const location = setupDom("/games");
    const setItemMock = vi.fn();
    const removeItemMock = vi.fn();
    Object.defineProperty(window, "sessionStorage", {
      value: {
        getItem: vi.fn((key: string) => (key === SIGNED_IN_MARKER ? "1" : null)),
        setItem: setItemMock,
        removeItem: removeItemMock,
        clear: vi.fn(),
      },
      writable: true,
      configurable: true,
    });

    // Successful /auth/me sets marker
    const fetchOk = makeFetchOk({ user: { id: "1", email: "test@example.com" } });
    vi.stubGlobal("fetch", fetchOk);

    const { api } = await import("./client.ts");
    await api("/api/v1/auth/me");
    expect(setItemMock).toHaveBeenCalledWith(SIGNED_IN_MARKER, "1");

    // Successful /auth/logout clears marker
    const fetchOkLogout = makeFetchOk(null);
    vi.stubGlobal("fetch", fetchOkLogout);
    await api("/api/v1/auth/logout", { method: "POST" });
    expect(removeItemMock).toHaveBeenCalledWith(SIGNED_IN_MARKER);
  });
});