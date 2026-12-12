import { Chess } from "chess.js";
import { api, ApiError } from "../../api/client";
import type { components } from "../../api/schema";
import { winProbability } from "../../lib/win-probability";

type Schema = components["schemas"];
type Game = Schema["Game"];
export type Account = Schema["IntegrationAccount"];
export const platforms = { chess_com: "Chess.com", lichess: "Lichess" };

export type Point = {
  fen: string; move: number; played: string; uci: string; san: string; loss: number; line: string;
};
type Review = { key?: Point; phases: number[]; lead: boolean };
type Detail = {
  format: string; clock: string; opening: string; time: string; moves: number;
  mate: boolean; review?: Review;
};
export type RecordGame = Detail & {
  id: string; date: string; site: string; player: string; color: "white" | "black";
  opponent: string; rating?: number; other?: number; result: "win" | "loss" | "draw";
};

export const wins = (games: RecordGame[]) => games.filter(g => g.result === "win").length;
export const rate = (games: RecordGame[]) => games.length ? Math.round(100 * wins(games) / games.length) : 0;
export function groups(games: RecordGame[], key: (g: RecordGame) => string) {
  const map = new Map<string, RecordGame[]>();
  for (const game of games) {
    const name = key(game);
    if (!map.has(name)) map.set(name, []);
    map.get(name)!.push(game);
  }
  return Array.from(map).sort((a,b) => b[1].length - a[1].length);
}
export const byRating = (games: RecordGame[]) => groups(games.filter(g => g.rating),
  g => [g.site, g.player, g.format].join(" · "));

export function demoGames(games: Game[], details: Record<string, Detail>): RecordGame[] {
  const records: RecordGame[] = [];
  for (const g of games) {
    const color = g.user_color;
    if (!details[g.id] || !color || color === "unknown") continue;
    const opp = color === "white" ? "black" : "white";
    const victory = color === "white" ? "1-0" : "0-1";
    records.push({
      ...details[g.id], id:g.id, color, date:g.played_at!, site:g.source_name!,
      player:g.players[color], opponent:g.players[opp],
      rating:Number(g.players[color+"_elo"]), other:Number(g.players[opp+"_elo"]),
      result:g.result === victory ? "win" : g.result === "1/2-1/2" ? "draw" : "loss",
    });
  }
  return records.sort((a,b) => a.date.localeCompare(b.date));
}

function review_for_mover(positions: Schema["PositionAnalysis"][], color: RecordGame["color"]): Review | undefined {
  const review: Review = { phases:[0,0,0], lead:false };
  const before = new Map(positions.map(p => [p.ply, p.fen]));
  let seen = false;
  for (const p of positions) {
    if (p.mock || p.ply < 1 || (p.ply % 2 === 1) !== (color === "white")) continue;
    const fen = before.get(p.ply - 1);
    if (!fen || !p.played_move) continue;
    const move = Number(fen.split(" ")[5]) || Math.ceil(p.ply / 2);
    const loss = Math.round((winProbability(p.eval_before) - winProbability(p.eval_after)) * (color === "white" ? 10 : -10)) / 10;
    if (loss >= 20) review.phases[move <= 10 ? 0 : move <= 30 ? 1 : 2]++;
    const chance = winProbability(p.eval_before);
    if ((color === "white" ? chance : 100 - chance) >= 75) review.lead = true;
    seen = true;
    if (!p.best_move || loss <= (review.key?.loss ?? 0)) continue;
    try {
      const board = new Chess(fen);
      const best = board.move(p.best_move);
      const played = new Chess(fen).move(p.played_move);
      if (best.san === played.san) continue;
      const variation = new Chess(fen);
      const line: string[] = [];
      for (const token of (p.pv ?? []).slice(0,6)) {
        try { line.push(variation.move(token).san); } catch { break; }
      }
      review.key = {
        fen, move, played:played.san, uci:best.lan, san:best.san, loss,
        line:line[0] === best.san ? line.join(" ") : best.san,
      };
    } catch {
      // An incomplete engine line cannot become a practice prompt.
      continue;
    }
  }
  return seen ? review : undefined;
}

async function pages<T>(path:string, signal:AbortSignal) {
  const all:T[] = [];
  for (let page=1; ;page++) {
    const batch = await api<{items:T[];pagination:{total:number}}>(path+"?page="+page+"&page_size=100",{signal});
    all.push(...batch.items);
    if (!batch.items.length || all.length >= batch.pagination.total) return all;
  }
}

const accounts = "/api/v1/integrations/accounts";
export function listAccounts(signal:AbortSignal) {
  return pages<Account>(accounts,signal);
}
export async function syncPlayer(platform: Account["platform"], username:string, signal:AbortSignal, until?:string) {
  const existing = (await listAccounts(signal)).find(a => a.platform===platform && a.username.toLowerCase()===username.toLowerCase());
  let account = existing ?? await api<Account>(accounts,{method:"POST",signal,body:JSON.stringify({platform,username})});
  const path = accounts+"/"+account.id;
  if (account.sync_status !== "syncing") {
    await api(path+"/sync",{method:"POST",signal,body:JSON.stringify({max_games:500,until})});
  }
  for (let i=0;i<60;i++) {
    await new Promise(resolve => setTimeout(resolve,2000));
    account = await api<Account>(path,{signal});
    if (account.sync_status === "completed") return account;
    if (account.sync_status === "failed") throw new Error("Import failed. "+(account.sync_error_code ?? "Try again later."));
  }
  throw new Error("Import is still running. Reopen this account later to see the games.");
}

export async function loadGames(signal:AbortSignal, account?:Account) {
  if (!account) {
    const details = (await import("../../mocks/insights.json")).default;
    return demoGames(await pages<Game>("/api/v1/games",signal), details);
  }
  const imported = await pages<Schema["IntegrationGame"]>(accounts+"/"+account.id+"/games",signal);
  if (!imported.length) return [];
  const records = new Map((await pages<Game>("/api/v1/games",signal)).map(g => [g.id,g]));
  const games:RecordGame[] = [];
  for (const [i,item] of imported.entries()) {
    // Yield while replaying a large library so the controls stay responsive.
    if (i && i % 10 === 0) await new Promise(resolve=>setTimeout(resolve,0));
    signal.throwIfAborted();
    const game = records.get(item.game_id);
    if (!game) continue;
    const board = new Chess();
    try { board.loadPgn(game.pgn_text); } catch { continue; }
    const headers = board.getHeaders();
    const history = board.history();
    if (!history.length) continue;
    const rating = Number(headers[item.colour === "white" ? "WhiteElo" : "BlackElo"]);
    games.push({
      id:item.game_id, site:platforms[account.platform], player:account.username, color:item.colour,
      opponent:item.opponent.name, other:item.opponent.rating ?? undefined, rating:item.rated && rating > 0 ? rating : undefined,
      result:item.result, date:item.played_at.slice(0,10), time:item.played_at.slice(11,19),
      format:item.time_class[0].toUpperCase()+item.time_class.slice(1), clock:item.time_control,
      opening:item.opening || headers.Opening || item.eco || history.slice(0,2).join(" "),
      mate:board.isCheckmate(), moves:Math.ceil(history.length/2),
    });
  }
  // Limit requests for saved analyses. Never start expensive engine jobs on page load.
  for (const game of games.slice(0,12)) {
    try {
      const positions = await api<Schema["PositionAnalysis"][]>("/api/v1/games/"+game.id+"/analysis",{signal});
      game.review = review_for_mover(positions,game.color);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
    }
  }
  return games.reverse();
}
