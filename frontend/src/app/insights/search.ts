"use server";

import { publicPlayerRequest } from "../../api/client";
import type { Account } from "./data";

type Platform = Account["platform"];
type Rating = {
  format: string;
  rating: number;
  best?: number;
  games?: number;
  provisional?: boolean;
  record?: { win: number; draw: number; loss: number };
};
export type PublicPlayer = {
  platform: Platform;
  username: string;
  title?: string;
  country?: string;
  joined?: string;
  lastSeen?: string;
  total?: number;
  ratings: Rating[];
  partial: boolean;
  checked: number;
};
type Result = { profile: PublicPlayer } | { error: string };

function fields(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function count(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function date(value: unknown, scale: number) {
  const time = count(value);
  if (!time) return undefined;
  const d = new Date(time * scale);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString().slice(0, 10);
}

function ratings(source: Record<string, unknown>, lichess: boolean) {
  const rows: Rating[] = [];
  const formats = lichess
    ? ["Blitz", "Rapid", "Bullet", "Classical", "Correspondence", "UltraBullet", "Puzzle"]
    : ["Blitz", "Rapid", "Bullet", "Daily"];
  for (const format of formats) {
    const key = format === "UltraBullet" ? "ultraBullet" : format.toLowerCase();
    const item = fields(source[lichess ? key : "chess_" + key]);
    const rating = count(lichess ? item.rating : fields(item.last).rating);
    if (!rating || (lichess && item.games === 0)) continue;
    const row: Rating = { format, rating };
    if (lichess) {
      row.games = count(item.games);
      row.provisional = item.prov === true;
    } else {
      row.best = count(fields(item.best).rating);
      const record = fields(item.record);
      const win = count(record.win), draw = count(record.draw), loss = count(record.loss);
      if (win !== undefined && draw !== undefined && loss !== undefined) {
        row.record = { win, draw, loss };
        row.games = win + draw + loss;
      }
    }
    rows.push(row);
  }
  return rows;
}

// One lookup at a time per provider in this server process. Cache successful
// responses briefly and observe the provider's cooldown even for new usernames.
const cache = new Map<string, PublicPlayer>();
const busy = new Set<Platform>();
const cooldown = new Map<Platform, number>();

async function request(platform: Platform, name: string, stats = false) {
  const response = await publicPlayerRequest(platform, name, stats);
  if (response.status === 429) {
    const retry = response.headers.get("retry-after");
    const milliseconds = retry && !/^\d+$/.test(retry)
      ? Date.parse(retry) - Date.now() : Number(retry) * 1000;
    cooldown.set(platform, Date.now() + Math.max(60000, milliseconds || 0));
  }
  return response;
}

export async function searchPlayer(platform: Platform, username: string): Promise<Result> {
  if (platform !== "chess_com" && platform !== "lichess") return {error: "Select a supported platform."};
  const name = typeof username === "string" ? username.trim().toLowerCase() : "";
  if (!/^[a-z0-9_-]{2,30}$/.test(name)) {
    return {error: "Use 2–30 letters, numbers, underscores or hyphens."};
  }
  const lichess = platform === "lichess";
  const site = lichess ? "Lichess" : "Chess.com";
  const key = platform + ":" + name;
  const saved = cache.get(key);
  if (saved && Date.now() - saved.checked < 60000) return {profile:saved};
  const limit = {error: site + " is limiting searches. Wait at least a minute before retrying."};
  if ((cooldown.get(platform) ?? 0) > Date.now()) return limit;
  if (busy.has(platform)) return {error: "Another search is running. Please retry in a few seconds."};
  busy.add(platform);
  try {
    const response = await request(platform, name);
    if (response.status === 404) return {error: "Player not found on " + site + ". Check the username and platform."};
    if (response.status === 429) return limit;
    if (!response.ok) return {error: site + " is temporarily unavailable. Please retry."};
    const data = fields(await response.json());
    if (typeof data.username !== "string" || data.username.toLowerCase() !== name) {
      return {error: site + " returned an incomplete profile."};
    }
    const info = fields(data.profile);
    const country = lichess ? (info.flag ?? info.country) : data.country;
    const code = typeof country === "string" ? country.split("/").pop() : undefined;
    let source = fields(data.perfs);
    let partial = false;
    if (!lichess) {
      try {
        const stats = await request(platform, name, true);
        partial = !stats.ok;
        source = stats.ok ? fields(await stats.json()) : {};
      } catch {
        partial = true;
      }
    }
    const profile: PublicPlayer = {
      username: data.username, platform, partial,
      title: typeof data.title === "string" ? data.title : undefined,
      country: code && /^[A-Z]{2}$/.test(code) ? code : undefined,
      joined: lichess ? date(data.createdAt, 1) : date(data.joined, 1000),
      lastSeen: lichess ? date(data.seenAt, 1) : date(data.last_online, 1000),
      total: count(fields(data.count).all),
      ratings: ratings(source, lichess),
      checked: Date.now(),
    };
    if (!partial) {
      if (cache.size >= 100) cache.delete(cache.keys().next().value!);
      cache.set(key, profile);
    }
    return {profile};
  } catch {
    return {error: "Could not reach " + site + ". Check your connection and try again."};
  } finally {
    busy.delete(platform);
  }
}
