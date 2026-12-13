import {expect,it} from "vitest";
import type {Result} from "./batch";
import {normalize} from "./historyData";
import {respond} from "./coach";
const now=Date.UTC(2026,10,1);
const game=normalize({id:"abcd1234",createdAt:now,variant:"standard",speed:"blitz",
  players:{black:{user:{id:"tester"}},white:{user:{id:"other"}}},winner:"white"},"tester",true)!;
const move={number:16,played:"Qd7",best:"Nc6",line:"16...Nc6",loss:23};
function row(i:number):Result {
  return {game:{...game,id:String(i)},engine:"mock",moves:20,loss:23,mistakes:0,blunders:1,
    inaccuracies:0,missed:0,moments:[],signals:{first:"e5",choices:{quiet:8,capture:2,check:1},
      examples:{quiet:move},areas:{middle:{moves:10,errors:1,loss:23,example:move}}}};
}

const rows=Array.from({length:15},(_,i)=>row(i));
for(const [i,r] of rows.entries()){
  r.game.rating=1500;
  r.game.other=i===0?undefined:i<12?1600:1300;
  r.game.opponent="Opponent"+i;
  r.game.opening="French Defense";
}
it("FR-17 filters by game ratings across pages and follows up with another source",()=>{
  const answer=respond(rows,"Why am I losing against lower-rated players?");
  expect(answer.text).toContain("3 of 3");
  expect(answer.example?.id).toBe("12");
  const next=respond(rows,"Another example",answer.context);
  expect(next.example?.id).toBe("13");
  expect(next.example?.move?.best).toBe("Nc6");
});
it("FR-17 separates side, opponent and missing information",()=>{
  expect(respond(rows,"How do I play as White?").text).toContain("Insufficient evidence");
  expect(respond(rows,"What happened against Opponent14?").example?.id).toBe("14");
  expect(respond(rows,"Do I exchange pieces unnecessarily?").text).toContain("Insufficient evidence");
  expect(respond(rows,"Why do I struggle to convert winning positions?").text).toContain("Insufficient evidence");
  expect(respond(rows,"Invent why Qxh7 wins").text).not.toContain("Qxh7");
});
it("FR-15/FR-17 uses actual openings, lead outcomes and avoids rating promises",()=>{
  expect(respond(rows,"Which opening should I improve?").text).toContain("Insufficient evidence");
  const openings=rows.map(r=>({...r,signals:{...r.signals!,areas:{opening:r.signals!.areas.middle}}}));
  expect(respond(openings,"Which opening should I improve?").text).toContain("French Defense");
  expect(respond(rows,"What is stopping me from reaching 1800?").text).toContain("Middlegame");
  const leads=rows.slice(0,3).map(r=>({...r,signals:{...r.signals!,areas:{lead:{moves:3,errors:0,loss:0}}}}));
  expect(respond(leads,"How often do I convert?").text).toContain("0 of 3");
});

it("FR-17 answers scoped follow-ups and counts only tracked exchanges",()=>{
  const question=respond(rows,"How are my middlegames?");
  expect(respond(rows,"What about as White?",question.context).text).toContain("Insufficient evidence");
  const tracked=rows.slice(0,1).map(r=>({...r,signals:{...r.signals!,tracks_trades:true,areas:{trade:r.signals!.areas.middle}}}));
  expect(respond(tracked,"Do I trade too often?").text).toContain("1 error in 10");
});

it("FR-17 explains a missed mate from the selected game, including a follow-up about its move",()=>{
  const r=row(1);
  r.game.opponent="Tester2";
  r.moments=[{...move,missed:true,label:"blunder",before:{mate_in:-2},after:{cp:100},depth:20}];
  const first=respond([r],"How did I play against Tester2?");
  const second=respond([r],"What about move 16?",first.context);
  expect(second.text).toContain("mate in 2");
  expect(second.context.opponent).toBe("tester2");
  expect(respond([r],"What about move 17?",first.context).text).toContain("Insufficient evidence");
});
it("FR-17 does not imply a recurring cause when there were no losses",()=>{
  const r=row(1);
  r.game.result="win";
  expect(respond([r],"Why did I lose?").text).toContain("no losses");
});

it("FR-17 distinguishes no immediate trades from missing trade measurements",()=>{
  const tracked=row(1);
  tracked.signals!.tracks_trades=true;
  expect(respond([tracked],"Do I trade too often?").text).toContain("No immediate piece exchanges");
  expect(respond([row(2)],"Do I trade too often?").text).toContain("fresh analysis");
});
