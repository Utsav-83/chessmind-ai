import { publicArchiveRequest } from "../../api/client";
import { normalize, type Game, type SourceGame } from "./historyData";
import type { PublicPlayer } from "./search";

type Platform=PublicPlayer["platform"];
// Profile lookup and archive requests share one provider cooldown.
export const busy = new Set<Platform>();
export const cooldown = new Map<Platform, number>();

export function observeLimit(platform:Platform, response:Response) {
  if (response.status === 429) {
    const retry = response.headers.get("retry-after");
    const milliseconds = retry && !/^\d+$/.test(retry)
      ? Date.parse(retry) - Date.now() : Number(retry) * 1000;
    cooldown.set(platform, Date.now() + Math.max(60000, milliseconds || 0));
  }
}

type Page = {games:(Game & {pgn?:string})[]; next:string[]; skipped:number} | {error:string};
export async function readArchive(platform:Platform, username:string, cursor:string, moveLimit=0):Promise<Page> {
  const name=typeof username==="string" ? username.toLowerCase() : "";
  const lichess=platform==="lichess";
  if ((!lichess && platform!=="chess_com") || !/^[a-z0-9_-]{2,30}$/.test(name) ||
      typeof cursor!=="string" || (cursor && !(lichess ? /^\d{1,13}$/ : /^\d{4}\/(0[1-9]|1[0-2])$/).test(cursor)))
    return {error:"Invalid archive request."};
  const limit={error:"The platform is limiting requests. Wait at least one minute and resume."};
  if ((cooldown.get(platform)??0)>Date.now()) return limit;
  if (busy.has(platform)) return {error:"A search is running. Resume in a few seconds."};
  busy.add(platform);
  try {
    const response=await publicArchiveRequest(platform,name,cursor,moveLimit);
    observeLimit(platform,response);
    if (response.status===429) return limit;
    if (!response.ok) return {error:"Game archive unavailable ("+response.status+"). Resume shortly."};
    let rows:SourceGame[];
    let next:string[]=[];
    if (lichess) {
      rows=(await response.text()).split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line));
      if (rows.length>=(moveLimit || 300)) {
        const oldest=Number(rows.at(-1)?.createdAt);
        if (!oldest || (cursor && oldest>Number(cursor))) throw Error("Invalid cursor");
        next=[String(oldest-1)];
      }
    } else {
      const data=await response.json();
      if (!cursor) {
        const months:string[]=data.archives.map((url:string)=>{
          const month=url.match(/\/games\/(\d{4}\/(?:0[1-9]|1[0-2]))$/)?.[1];
          if (!month) throw Error("Invalid archive month");
          return month;
        });
        return {games:[], next:[...new Set(months)].sort().reverse(), skipped:0};
      }
      if (!Array.isArray(data.games)) throw Error("Invalid games");
      rows=data.games;
    }
    const games:(Game & {pgn?:string})[]=rows.flatMap(row=>{
      const game=normalize(row,name,lichess);
      if (!game) return [];
      if (!moveLimit) return [game];
      const pgn=lichess ? row.moves : row.pgn;
      if (!game.standard || typeof pgn!=="string" || !pgn.trim() || pgn.length>262144) return [];
      return [{...game,pgn}];
    });
    return {games,next,skipped:rows.length-games.length};
  } catch {
    return {error:"The archive download was interrupted. Resume to retry this batch."};
  } finally {
    busy.delete(platform);
  }
}
