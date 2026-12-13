import { expect, it, vi } from "vitest";
import { readArchive } from "./archive";
import { normalize } from "./historyData";
import { selectGames, runBatch, newBatch, validateOptions, DEFAULT_COUNT } from "./batch";

const game=normalize({id:"12345678",createdAt:1700000000000,variant:"standard",speed:"blitz",
  players:{black:{user:{id:"tester"}},white:{user:{id:"other"}}},winner:"white"},"tester",true)!;
const games=Array.from({length:32},(_,i)=>({...game,id:String(i),time:game.time+i,pgn:"1. e4 e5 *"}));

it("FR-04 selects 25 latest distinct standard games by default, respecting counts and UTC dates",()=>{
  expect(DEFAULT_COUNT).toBe(25);
  const sample=[...games,{...games[31],id:"variant",standard:false},games[30],{...games[31],id:"empty",pgn:""}];
  const picks=selectGames(sample,{count:DEFAULT_COUNT},new Set());
  expect(picks).toHaveLength(25);
  expect(picks[0].id).toBe("31");
  expect(picks.at(-1)?.id).toBe("7");
  expect(selectGames(sample,{count:1},new Set(["31"]))[0].id).toBe("30");
  expect(selectGames(sample,{count:null,from:"2023-11-15"},new Set())).toHaveLength(0);
  expect(selectGames(sample,{count:null,to:"2023-11-14"},new Set())).toHaveLength(32);
  for(const count of [0,-2,1.5,NaN]) expect(validateOptions({count})).toBe(false);
  expect(validateOptions({count:10,from:"2025-03-01",to:"2024-01-01"})).toBe(false);
});

it("FR-04 NFR-02 keeps progress when paused and retries only unfinished games",async()=>{
  const job=newBatch({count:3});
  const read=vi.fn(async()=>({games,next:[],skipped:0}));
  const analyze=vi.fn(async()=>({engine:"mock",moves:2,loss:5,mistakes:0,inaccuracies:0,blunders:0,missed:0,moments:[]}));
  analyze.mockImplementationOnce(async()=>{job.state="pausing";return {engine:"mock",moves:2,loss:5,mistakes:0,inaccuracies:0,blunders:0,missed:0,moments:[]};});
  await runBatch(job,read,analyze);
  expect(job.state).toBe("paused");
  expect(job.results).toHaveLength(1);
  analyze.mockRejectedValueOnce(Error("engine failed"));
  await runBatch(job,read,analyze);
  expect(job.state).toBe("failed");
  await runBatch(job,read,analyze);
  expect(job.state).toBe("complete");
  expect(job.results.map(r=>r.game.id)).toEqual(["31","30","29"]);
  expect(read).toHaveBeenCalledTimes(1);
  expect(analyze).toHaveBeenCalledTimes(4);
});

it("FR-04 retrieves moves only for engine requests on both platforms",async()=>{
  const line=JSON.stringify({id:"abcdefgh",createdAt:1700000000000,variant:"standard",speed:"blitz",
    players:{black:{user:{id:"tester"}},white:{user:{id:"other"}}},winner:"white",moves:"e4 e5 Nf3"});
  const fetcher=vi.fn().mockResolvedValueOnce(new Response(line))
    .mockResolvedValueOnce(Response.json({games:[{url:"https://www.chess.com/game/live/12",rules:"chess",
      time_class:"rapid",end_time:1700000000,white:{username:"tester",result:"win"},black:{username:"opponent"},
      pgn:"1. e4 e5 2. Nf3 *"}]}));
  vi.stubGlobal("fetch",fetcher);
  try {
    expect(await readArchive("lichess","tester","",25)).toMatchObject({games:[{pgn:"e4 e5 Nf3",color:"Black"}]});
    const query=new URL(fetcher.mock.calls[0][0]).searchParams;
    expect(query.get("moves")).toBe("true");
    expect(query.get("max")).toBe("25");
    expect(await readArchive("chess_com","tester","2023/11",25)).toMatchObject({games:[{pgn:"1. e4 e5 2. Nf3 *",color:"White"}]});
  } finally {vi.unstubAllGlobals();}
});

it("NFR-02 cancels between games and does not expose raw PGNs in results",async()=>{
  const job=newBatch({count:null});
  const analyze=vi.fn(async()=>{
    if (job.results.length) job.state="cancelled";
    return {engine:"mock",moves:1,loss:0,mistakes:0,inaccuracies:0,blunders:0,missed:0,moments:[]};
  });
  await runBatch(job,async()=>({games,next:[],skipped:0}),analyze);
  expect(job.state).toBe("cancelled");
  expect(job.results).toHaveLength(1);
  expect(job.results[0].game).not.toHaveProperty("pgn");
  expect(job.pending).toHaveLength(0);
});

it("FR-04 skips empty games and reads older pages to fill the count",async()=>{
  const job=newBatch({count:2});
  const read=vi.fn(async(cursor:string)=>cursor
    ? {games:[games[1],games[0]],next:[],skipped:0}
    : {games:[games[2],games[1]],next:["earlier"],skipped:0});
  await runBatch(job,read,async game=>game.id==="2"?null:
    {engine:"mock",moves:1,loss:0,mistakes:0,inaccuracies:0,blunders:0,missed:0,moments:[]});
  expect(job.results.map(g=>g.game.id)).toEqual(["1","0"]);
  expect(job.skipped).toBe(1);
});
