import { afterEach, expect, it, vi } from "vitest";
import { searchPlayer } from "./search";

const respond = (...responses: Response[]) => {
  const stub = vi.fn(async () => responses.shift());
  vi.stubGlobal("fetch", stub);
  return stub;
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("FR-14 searches Chess.com by normalized name and returns only public chess fields", async () => {
  const stub = respond(Response.json({ username:"example", joined:1704067200, country:"https://api.chess.com/pub/country/IN", bio:"unneeded" }),
    Response.json({chess_rapid:{last:{rating:1375}, best:{rating:1400}, record:{win:4,loss:2,draw:1}}}));
  const result = await searchPlayer("chess_com"," Example ");
  expect(stub.mock.calls).toEqual([
    ["https://api.chess.com/pub/player/example", expect.objectContaining({credentials:"omit"})],
    ["https://api.chess.com/pub/player/example/stats", expect.objectContaining({credentials:"omit"})],
  ]);
  expect(result).toMatchObject({profile:{username:"example",joined:"2024-01-01",country:"IN",ratings:[{format:"Rapid",rating:1375,games:7,best:1400}]}});
  expect(JSON.stringify(result)).not.toContain("unneeded");
});

it("FR-14 reads Lichess ratings and timestamps from one public request",async()=>{
  const stub=respond(Response.json({username:"Player_2",createdAt:1704067200000,profile:{flag:"IN"},count:{all:101,rated:80,win:41,loss:50,draw:10},
    perfs:{rapid:{games:0,rating:1500},blitz:{games:60,rating:1740,prov:true}}}));
  const result=await searchPlayer("lichess","player_2");
  expect(stub).toHaveBeenCalledTimes(1);
  expect(stub).toHaveBeenCalledWith("https://lichess.org/api/user/player_2",expect.anything());
  expect(result).toMatchObject({profile:{username:"Player_2",joined:"2024-01-01",total:101,rated:80,results:{win:41,loss:50,draw:10},ratings:[{format:"Blitz",rating:1740,provisional:true}]}});
});

it("FR-14 rejects invalid usernames and unknown platforms before sending requests",async()=>{
  const stub=respond();
  for (const name of ["../foo", "bad?x=1", "   ", "name/name"]) {
    expect(await searchPlayer("lichess",name)).toHaveProperty("error");
  }
  expect(await searchPlayer("unknown" as "lichess","player")).toHaveProperty("error");
  expect(stub).not.toHaveBeenCalled();
});

it("FR-14 distinguishes missing accounts and unavailable providers",async()=>{
  respond(new Response(null,{status:404}),new Response(null,{status:503}));
  expect(await searchPlayer("lichess","missing")).toMatchObject({error:expect.stringMatching(/not found/i)});
  expect(await searchPlayer("chess_com","unavailable")).toMatchObject({error:expect.stringMatching(/unavailable/i)});
});

it("FR-14 keeps the public profile if Chess.com stats fail",async()=>{
  respond(Response.json({username:"partial"}),new Response(null,{status:502}));
  expect(await searchPlayer("chess_com","partial")).toMatchObject({profile:{username:"partial",ratings:[],partial:true}});
});

it("FR-14 respects a provider cooldown after a rate limit",async()=>{
  const stub=respond(new Response(null,{status:429}));
  expect(await searchPlayer("lichess","busy")).toHaveProperty("error");
  expect(await searchPlayer("lichess","retry")).toHaveProperty("error");
  expect(stub).toHaveBeenCalledTimes(1);
});
