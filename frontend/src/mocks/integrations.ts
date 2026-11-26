import type { components } from "../api/schema";
import { MockIntegrationError, assertUsernameValid } from "./pgn-rules";
export { MockIntegrationError, assertUsernameValid } from "./pgn-rules";

const INTEGRATIONS_STORAGE_KEY = "mock_integrations";
const INTEGRATION_GAMES_STORAGE_KEY = "mock_integration_games";

interface MockIntegrationAccount {
  id: string;
  platform: "chess_com" | "lichess";
  username: string;
  platform_user_id: string;
  profile: components["schemas"]["IntegrationAccount"]["profile"];
  ratings: components["schemas"]["IntegrationAccount"]["ratings"];
  sync_status: "idle" | "syncing" | "completed" | "failed";
  sync_error_code: "USER_NOT_FOUND" | "RATE_LIMITED" | "PLATFORM_UNAVAILABLE" | "INVALID_RESPONSE" | "INTERNAL" | null;
  imported_count: number;
  created_at: string;
  last_synced_at: string | null;
  ownership_verified: boolean;
}

interface MockIntegrationGame {
  id: string;
  game_id: string;
  platform_game_id: string;
  url: string;
  time_control: string;
  time_class: "bullet" | "blitz" | "rapid" | "daily" | "classical";
  rated: boolean;
  result: "win" | "loss" | "draw";
  colour: "white" | "black";
  opponent: {
    name: string;
    rating: number | null;
  };
  played_at: string;
  opening: string | null;
  eco: string | null;
  termination: string | null;
}

function getAccounts(): MockIntegrationAccount[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(INTEGRATIONS_STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

function saveAccounts(accounts: MockIntegrationAccount[]): void {
  if (typeof window !== "undefined") {
    localStorage.setItem(INTEGRATIONS_STORAGE_KEY, JSON.stringify(accounts));
  }
}

function getGames(): MockIntegrationGame[] {
  if (typeof window === "undefined") return [];
  try {
    const stored = localStorage.getItem(INTEGRATION_GAMES_STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

function saveGames(games: MockIntegrationGame[]): void {
  if (typeof window !== "undefined") {
    localStorage.setItem(INTEGRATION_GAMES_STORAGE_KEY, JSON.stringify(games));
  }
}

export function clearIntegrationsMocks(): void {
  if (typeof window !== "undefined") {
    localStorage.removeItem(INTEGRATIONS_STORAGE_KEY);
    localStorage.removeItem(INTEGRATION_GAMES_STORAGE_KEY);
  }
}

export function listIntegrationsMock(): components["schemas"]["IntegrationAccountPage"] {
  const accounts = getAccounts();
  const items: components["schemas"]["IntegrationAccount"][] = accounts.map((acc) => ({
    id: acc.id,
    platform: acc.platform,
    username: acc.username,
    platform_user_id: acc.platform_user_id,
    profile: acc.profile,
    ratings: acc.ratings,
    sync_status: acc.sync_status,
    sync_error_code: acc.sync_error_code,
    imported_count: acc.imported_count,
    created_at: acc.created_at,
    last_synced_at: acc.last_synced_at,
    ownership_verified: acc.ownership_verified,
  }));
  return { items, pagination: { page: 1, page_size: 20, total: items.length } };
}

export function connectIntegrationAccountMock(
  platform: "chess_com" | "lichess",
  username: string
): components["schemas"]["IntegrationAccount"] {
  assertUsernameValid(username);

  // Reserved usernames simulate platform client failures (contract 404/429/502).
  const reserved = username.toLowerCase();
  if (reserved === "notfound") {
    throw new MockIntegrationError("USER_NOT_FOUND", "Platform user not found.", 404);
  }
  if (reserved === "ratelimited") {
    throw new MockIntegrationError("RATE_LIMITED", "Platform rate limited, try again later.", 429, { "Retry-After": "60" });
  }
  if (reserved === "unavailable") {
    throw new MockIntegrationError("PLATFORM_UNAVAILABLE", "Platform temporarily unavailable.", 502);
  }

  const accounts = getAccounts();
  const canonicalUsername = username.toLowerCase();
  const existing = accounts.find((acc) => acc.platform === platform && acc.username.toLowerCase() === canonicalUsername);
  if (existing) {
    throw new MockIntegrationError("ALREADY_LINKED", "This account is already linked.", 409);
  }

  // Simulate platform user lookup (in real mode this would hit the platform API)
  // For mock, we create a fake profile based on username
  const platformUserId = `platform_${platform}_${username}`;
  const now = new Date().toISOString();

  const newAccount: MockIntegrationAccount = {
    id: crypto.randomUUID(),
    platform,
    username,
    platform_user_id: platformUserId,
    profile: {
      display_name: username,
      country: null,
      avatar_url: `https://api.dicebear.com/7.x/identicon/svg?seed=${username}`,
      title: null,
      join_date: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000 * 365 * 5).toISOString().split("T")[0],
      last_online: new Date().toISOString(),
      counts: { rated: 0, total: 0 },
    },
    ratings: {
      bullet: { rating: 1500 + Math.floor(Math.random() * 500), best: 1600, record: { win: 50, loss: 30, draw: 20 }, provisional: false, games: 100 },
      blitz: { rating: 1600 + Math.floor(Math.random() * 500), best: 1700, record: { win: 80, loss: 40, draw: 30 }, provisional: false, games: 150 },
      rapid: { rating: 1700 + Math.floor(Math.random() * 500), best: 1800, record: { win: 100, loss: 50, draw: 40 }, provisional: false, games: 200 },
      daily: { rating: 1800 + Math.floor(Math.random() * 500), best: 1900, record: { win: 80, loss: 40, draw: 30 }, provisional: false, games: 150 },
      classical: { rating: 1900 + Math.floor(Math.random() * 500), best: 2000, record: { win: 50, loss: 30, draw: 20 }, provisional: false, games: 100 },
    },
    sync_status: "idle",
    sync_error_code: null,
    imported_count: 0,
    created_at: now,
    last_synced_at: null,
    ownership_verified: false,
  };

  saveAccounts([...accounts, newAccount]);

  return {
    id: newAccount.id,
    platform: newAccount.platform,
    username: newAccount.username,
    platform_user_id: newAccount.platform_user_id,
    profile: newAccount.profile,
    ratings: newAccount.ratings,
    sync_status: newAccount.sync_status,
    sync_error_code: newAccount.sync_error_code,
    imported_count: newAccount.imported_count,
    created_at: newAccount.created_at,
    last_synced_at: newAccount.last_synced_at,
    ownership_verified: newAccount.ownership_verified,
  };
}

export function getIntegrationAccountMock(id: string): components["schemas"]["IntegrationAccount"] | null {
  const accounts = getAccounts();
  const acc = accounts.find((acc) => acc.id === id);
  if (!acc) return null;
  return {
    id: acc.id,
    platform: acc.platform,
    username: acc.username,
    platform_user_id: acc.platform_user_id,
    profile: acc.profile,
    ratings: acc.ratings,
    sync_status: acc.sync_status,
    sync_error_code: acc.sync_error_code,
    imported_count: acc.imported_count,
    created_at: acc.created_at,
    last_synced_at: acc.last_synced_at,
    ownership_verified: acc.ownership_verified,
  };
}

export function deleteIntegrationAccountMock(id: string, deleteGames: boolean): { success: boolean; deletedGames: number } {
  const accounts = getAccounts();
  const idx = accounts.findIndex((acc) => acc.id === id);
  if (idx === -1) throw new MockIntegrationError("NOT_FOUND", "Account not found.", 404);

  let deletedGames = 0;
  if (deleteGames) {
    const games = getGames();
    const account = accounts[idx];
    const gameIdsToDelete = games.filter((g) => g.platform_game_id.startsWith(`platform_${account.platform}_${account.username}_`)).map((g) => g.id);
    deletedGames = gameIdsToDelete.length;
    const remainingGames = games.filter((g) => !gameIdsToDelete.includes(g.id));
    saveGames(remainingGames);
  }

  accounts.splice(idx, 1);
  saveAccounts(accounts);

  return { success: true, deletedGames };
}

export function syncIntegrationAccountMock(
  id: string,
  options: {
    max_games?: number;
    since?: string;
    until?: string;
    filters?: { time_class?: string; rated?: boolean };
  },
  userId: string,
): components["schemas"]["Job"] {
  const accounts = getAccounts();
  const idx = accounts.findIndex((acc) => acc.id === id);
  if (idx === -1) throw new MockIntegrationError("NOT_FOUND", "Account not found.", 404);

  const account = accounts[idx];
  const maxGames = options.max_games ?? 100;
  const since = options.since;
  const until = options.until;
  const filters = options.filters ?? {};
  if (account.sync_status === "syncing") {
    throw new MockIntegrationError("SYNC_IN_PROGRESS", "Sync already in progress.", 409);
  }
  if (account.username.toLowerCase() === "ratelimited") {
    throw new MockIntegrationError("RATE_LIMITED", "Platform rate limited, try again later.", 429, { "Retry-After": "60" });
  }

  // Validate range
  if (since && until) {
    const sinceDate = new Date(since);
    const untilDate = new Date(until);
    if (untilDate <= sinceDate) {
      throw new MockIntegrationError("INVALID_RANGE", "until must be after since.", 422);
    }
  }

  // Simulate sync: mark as syncing, then complete after a delay
  accounts[idx] = { ...account, sync_status: "syncing", sync_error_code: null };
  saveAccounts(accounts);

  // In real mode this would be async via worker; here we complete immediately
  const fetched = Math.floor(Math.random() * 20) + 5;
  const imported = Math.floor(fetched * 0.7);

  // Generate mock games for this sync
  const newGames: MockIntegrationGame[] = [];
  for (let i = 0; i < imported; i++) {
    const newGame: MockIntegrationGame = {
      id: crypto.randomUUID(),
      game_id: crypto.randomUUID(),
      platform_game_id: `platform_${account.platform}_${account.username}_${Date.now()}_${i}`,
      url: `https://${account.platform === "chess_com" ? "chess.com" : "lichess.org"}/game/${account.platform_user_id}`,
      time_control: "600+5",
      time_class: "rapid",
      rated: true,
      result: Math.random() > 0.5 ? "win" : Math.random() > 0.25 ? "loss" : "draw",
      colour: Math.random() > 0.5 ? "white" : "black",
      opponent: {
        name: `Opponent${i}`,
        rating: 1400 + Math.floor(Math.random() * 500),
      },
      played_at: new Date(Date.now() - Math.random() * 365 * 24 * 60 * 60 * 1000).toISOString(),
      opening: "Sicilian Defense",
      eco: "B20",
      termination: "normal",
    };
    newGames.push(newGame);
  }

  // Save new games
  saveGames([...getGames(), ...newGames]);

  // Update account
  accounts[idx] = {
    ...accounts[idx],
    sync_status: "completed",
    sync_error_code: null,
    imported_count: accounts[idx].imported_count + imported,
    last_synced_at: new Date().toISOString(),
  };
  saveAccounts(accounts);

  // Return job
  return {
    id: crypto.randomUUID(),
    game_id: null,
    integration_account_id: id,
    user_id: userId,
    status: "completed",
    progress: 1,
    job_type: "integration_sync",
    settings_json: {
      account_id: id,
      max_games: maxGames,
      since: since ?? null,
      until: until ?? null,
      filters,
    },
    engine_name: null,
    engine_version: null,
    depth: null,
    time_limit_ms: null,
    multipv: null,
    error: null,
    created_at: new Date().toISOString(),
    started_at: new Date().toISOString(),
    finished_at: new Date().toISOString(),
    mock: true,
  };
}

export function listIntegrationGamesMock(
  id: string,
  page: number,
  pageSize: number,
  filters: { time_class?: string; result?: string; colour?: string; rated?: boolean; since?: string; until?: string; sort?: string }
): components["schemas"]["IntegrationGamePage"] {
  const games = getGames().filter((g) => {
    const account = getAccounts().find((acc) => acc.id === id);
    if (!account) return false;
    const prefix = `platform_${account.platform}_${account.username}_`;
    return g.platform_game_id.startsWith(prefix);
  });

  // Apply filters
  let filtered = games;
  if (filters.time_class) filtered = filtered.filter((g) => g.time_class === filters.time_class);
  if (filters.result) filtered = filtered.filter((g) => g.result === filters.result);
  if (filters.colour) filtered = filtered.filter((g) => g.colour === filters.colour);
  if (filters.rated !== undefined) filtered = filtered.filter((g) => g.rated === filters.rated);
  if (filters.since) filtered = filtered.filter((g) => new Date(g.played_at) >= new Date(filters.since!));
  if (filters.until) filtered = filtered.filter((g) => new Date(g.played_at) <= new Date(filters.until!));
  if (filters.sort === "played_at_asc") filtered.sort((a, b) => new Date(a.played_at).getTime() - new Date(b.played_at).getTime());
  else filtered.sort((a, b) => new Date(b.played_at).getTime() - new Date(a.played_at).getTime());

  const items: components["schemas"]["IntegrationGame"][] = filtered.map((g) => ({
    id: g.id,
    game_id: g.game_id,
    platform_game_id: g.platform_game_id,
    url: g.url,
    time_control: g.time_control,
    time_class: g.time_class,
    rated: g.rated,
    result: g.result,
    colour: g.colour,
    opponent: { name: g.opponent.name, rating: g.opponent.rating },
    played_at: g.played_at,
    opening: g.opening,
    eco: g.eco,
    termination: g.termination,
  }));

  const start = (page - 1) * pageSize;
  const pageItems = items.slice(start, start + pageSize);
  return { items: pageItems, pagination: { page, page_size: pageSize, total: items.length } };
}

export function mockIntegrationJobResult(fetched: number, imported: number, duplicates: number, skippedInvalid: number, skippedVariant: number): components["schemas"]["IntegrationSyncResult"] {
  return {
    fetched,
    imported,
    duplicates,
    skipped_invalid: skippedInvalid,
    skipped_variant: skippedVariant,
  };
}
