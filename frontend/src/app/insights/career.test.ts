import { afterEach, expect, it, vi } from "vitest";
import { historyPage } from "./search";
import { advice, normalize, record } from "./historyData";

afterEach(() => { vi.unstubAllGlobals(); });
const game = { id:"abcdefgh", createdAt:1700000000000, variant:"standard", speed:"blitz",
  players:{black:{user:{id:"tester"},rating:1500},white:{user:{id:"other"}}},
  status:"outoftime", winner:"white", opening:{name:"Italian Game: Test"}, rated:true };

it("FR-14 follows monthly archives on the fixed Chess.com host and reads Black's result",async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(Response.json({archives:["https://api.chess.com/pub/player/tester/games/2024/01"]}))
    .mockResolvedValueOnce(Response.json({games:[{url:"https://www.chess.com/game/live/123",rules:"chess",time_class:"rapid",
      end_time:1700000000,white:{username:"Other",result:"resigned"},black:{username:"Tester",result:"win"}}]}));
  vi.stubGlobal("fetch",fetcher);
  const index=await historyPage("chess_com","Tester","");
  expect(index).toMatchObject({next:["2024/01"]});
  expect(await historyPage("chess_com","tester","2024/01")).toMatchObject({games:[{color:"Black",result:"win",format:"Rapid"}]});
  expect(fetcher.mock.calls[1][0]).toBe("https://api.chess.com/pub/player/tester/games/2024/01");
  expect(await historyPage("chess_com","tester","../")).toHaveProperty("error");
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("FR-14 reads Lichess NDJSON beyond the first page and separates variants",async()=>{
  const rows=Array.from({length:300},(_,i)=>JSON.stringify({...game,id:"abcd"+String(1000+i),createdAt:game.createdAt-i}));
  const fetcher=vi.fn().mockResolvedValueOnce(new Response(rows.join("\n"))).mockResolvedValueOnce(new Response(""));
  vi.stubGlobal("fetch",fetcher);
  const page=await historyPage("lichess","tester","");
  if ("error" in page) throw Error(page.error);
  expect(page.games).toHaveLength(300);
  expect(page.games[0]).toMatchObject({result:"loss",timeout:true,opening:"Italian Game"});
  expect(page.next).toEqual([String(game.createdAt-300)]);
  expect(await historyPage("lichess","tester",page.next[0])).toMatchObject({games:[],next:[]});
  expect(fetcher.mock.calls[1][0]).toContain("until="+(game.createdAt-300));
  expect(normalize({...game,variant:"atomic"},"tester",true)?.standard).toBe(false);
});

it("FR-15 bases coaching on measured losses and skips weak evidence",()=>{
  const loss=normalize(game,"tester",true)!;
  expect(advice([loss]).join(" ")).not.toContain("clock");
  expect(advice(Array(20).fill(loss)).join(" ")).toContain("20 of 20");
  expect(advice(Array(20).fill(loss)).join(" ")).toContain("Italian Game");
});

it("FR-14 reports a broken archive instead of accepting a partial career",async()=>{
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(new Response("broken")));
  expect(await historyPage("lichess","tester","")).toHaveProperty("error");
});

it("FR-14 counts draws as half a point and does not mistake a disconnect for flagging",()=>{
  const draw=normalize({...game,status:"draw",winner:undefined},"tester",true)!;
  const disconnect=normalize({...game,status:"timeout"},"tester",true)!;
  expect(disconnect.timeout).toBe(false);
  expect(record([draw,disconnect])).toEqual({wins:0,draws:1,losses:1,score:25,rate:0});
  expect(normalize({...game,status:"aborted"},"tester",true)).toBeUndefined();
  expect(normalize(game,"stranger",true)).toBeUndefined();
});

it("FR-15 compares colors only with enough games and ties advice to the weaker side",()=>{
  const loss=normalize(game,"tester",true)!;
  const win={...loss,color:"White",result:"win",timeout:false};
  expect(advice([...Array(10).fill(loss),...Array(10).fill(win)]).join(" ")).toContain("as Black");
  expect(advice([loss,win]).join(" ")).not.toContain("as Black");
});

it("FR-14 rejects non-month cursors and respects archive cooldown across searches",async()=>{
  const fetcher=vi.fn().mockResolvedValue(new Response("",{status:429}));
  vi.stubGlobal("fetch",fetcher);
  expect(await historyPage("chess_com","tester","2024/99")).toHaveProperty("error");
  expect(await historyPage("chess_com","tester","")).toHaveProperty("error");
  expect(await historyPage("chess_com","another","")).toHaveProperty("error");
  expect(fetcher).toHaveBeenCalledTimes(1);
});
