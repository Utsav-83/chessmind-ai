import { Chess } from "chess.js";
import { afterEach, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { practiceGames } from "../../mocks/practice";
import details from "../../mocks/insights.json";
import { demoGames, wins, byRating, syncPlayer, loadGames, type Account } from "./data";

vi.mock("../../api/client", async importOriginal => ({
  ...await importOriginal<typeof import("../../api/client")>(), api:vi.fn()
}));
const request = vi.mocked(api);
afterEach(()=>{vi.useRealTimers();request.mockReset();});

it("FR-14 groups demo ratings by player and format without counting unrelated uploads",()=>{
  const games=demoGames([...practiceGames,{...practiceGames[0],id:"other"}],details);
  expect(games).toHaveLength(12);
  expect(wins(games)).toBe(9);
  expect(byRating(games).map(([,list])=>list.length)).toEqual([6,3,3]);
});

it("FR-15 every practice board matches the recorded move and a legal Stockfish line",()=>{
  for (const game of practiceGames) {
    const detail=details[game.id as keyof typeof details];
    const board=new Chess();
    board.loadPgn(game.pgn_text);
    const moves=board.history({verbose:true});
    const key=detail.review.key;
    const at=(key.move-1)*2+(game.user_color==="white"?0:1);
    expect(moves[at].before).toBe(key.fen);
    expect(moves[at].san).toBe(key.played);
    expect(new Chess(key.fen).move(key.uci).san).toBe(key.san);
  }
});

const account={id:"linked",platform:"chess_com",username:"Player",sync_status:"completed"} as Account;
const signal = new AbortController().signal;
const batch=(items:unknown[],total=items.length)=>({items,pagination:{total}});

it("FR-14 imports older games for an existing account without linking again",async()=>{
  vi.useFakeTimers();
  request.mockResolvedValueOnce(batch([account])).mockResolvedValueOnce({}).mockResolvedValueOnce(account);
  const until="2025-01-01T00:00:00Z";
  const sync=syncPlayer("chess_com","player",signal,until);
  await vi.advanceTimersByTimeAsync(2100);
  expect(await sync).toEqual(account);
  expect(request).toHaveBeenNthCalledWith(2,"/api/v1/integrations/accounts/linked/sync",
    expect.objectContaining({method:"POST",body:JSON.stringify({max_games:500,until})}));
});

it("FR-14 follows pagination, uses the imported color and ignores missing analysis",async()=>{
  const meta={game_id:"id",time_class:"blitz",time_control:"180+2",colour:"black",rated:true,
    opponent:{name:"Other",rating:1350},played_at:"2026-10-12T12:34:56Z",result:"draw"};
  const pgn_text='[BlackElo "1400"]\n\n1. e4 e5 1/2-1/2';
  request.mockResolvedValueOnce(batch([meta])).mockResolvedValueOnce(batch([{id:"unrelated"}],2))
    .mockResolvedValueOnce(batch([{id:"id",pgn_text}],2)).mockResolvedValueOnce([]);
  const games=await loadGames(signal,account);
  expect(games).toHaveLength(1);
  expect(games[0]).toMatchObject({color:"black",rating:1400,result:"draw",review:undefined});
  expect(wins(games)).toBe(0);
});

it("FR-15 scores a Black mistake from White-oriented engine values",async()=>{
  const meta={game_id:"id",time_class:"rapid",colour:"black",opponent:{name:"Other"},
    played_at:"2026-10-12T12:34:56Z",result:"loss"};
  const b=new Chess();b.move("e4");
  const positions=[{ply:1,fen:b.fen()},{ply:2,eval_before:{cp:0},eval_after:{cp:400},played_move:"f7f6",best_move:"e7e5"}];
  request.mockResolvedValueOnce(batch([meta])).mockResolvedValueOnce(batch([{id:"id",pgn_text:"1. e4 f6 1-0"}])).mockResolvedValueOnce(positions);
  const [game]=await loadGames(signal,account);
  expect(game.review?.key?.san).toBe("e5");
  expect(game.review?.key?.loss).toBeGreaterThan(20);
  expect(game.review?.phases).toEqual([1,0,0]);
});
