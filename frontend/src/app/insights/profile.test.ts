import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {StyleReport} from "./StyleReport";
import {vi} from "vitest";
import {expect,it} from "vitest";
import {newBatch,snapshot,type Result} from "./batch";
import {buildProfile} from "./profile";
import {normalize} from "./historyData";

const now=Date.UTC(2026,10,1);
const game=normalize({id:"abcd1234",createdAt:now,variant:"standard",speed:"blitz",
  players:{black:{user:{id:"tester"}},white:{user:{id:"other"}}},winner:"white"},"tester",true)!;
const move={number:16,played:"Qd7",best:"Nc6",line:"16...Nc6",loss:23};
function row(i:number):Result {
  return {game:{...game,id:String(i)},engine:"mock",moves:20,loss:23,mistakes:0,blunders:1,
    inaccuracies:0,missed:0,moments:[],signals:{first:"e5",choices:{quiet:8,capture:2,check:1},
      examples:{quiet:move},areas:{middle:{moves:10,errors:1,loss:23,example:move}}}};
}
it("FR-14 needs three separate games for a recurring issue and ignores old reports",()=>{
  const old={...row(0),signals:undefined};
  expect(buildProfile([old],now).games).toBe(0);
  const p=buildProfile([row(1),row(2),row(2),old],now);
  expect(p.games).toBe(2);
  expect(p.focus).toHaveLength(0);
  expect(p.style).toBeNull();
});
it("FR-14 uses all completed games across pages with examples and confidence",()=>{
  const job=newBatch({count:12});
  job.results=Array.from({length:12},(_,i)=>row(i));
  const p=snapshot("test",job,1).profile;
  expect(p.games).toBe(12);
  expect(p.style?.label).toContain("Quiet");
  expect(p.style?.choices.quiet).toBe(96);
  expect(p.openings[0]).toMatchObject({side:"Black",move:"e5",count:12});
  expect(p.focus[0]).toMatchObject({area:"middle",affected:12,confidence:71});
  expect(p.focus[0].examples[0].move?.played).toBe("Qd7");
});
it("FR-14/FR-15 ranks equally costly recent errors first without calling every loss a flag",()=>{
  const rows=Array.from({length:6},(_,i)=>row(i));
  for(const r of rows.slice(0,3)){
    r.game.time-=60*86400000;
    r.signals!.areas={opening:r.signals!.areas.middle};
  }
  const p=buildProfile(rows,now);
  expect(p.focus.map(f=>f.area)).toEqual(["middle","opening"]);
  expect(p.timeouts).toBe(0);
});
it("FR-14 separates advantage conversion from timeout losses and missing opportunities",()=>{
  const rows=Array.from({length:5},(_,i)=>row(i));
  for(const r of rows.slice(0,3)) {
    r.game.timeout=true;
    r.signals!.areas.lead={moves:4,errors:0,loss:0};
  }
  rows[1].game.result="win"; rows[1].game.timeout=false;
  const p=buildProfile(rows,now);
  expect(p.leads).toBe(3);
  expect(p.converted).toBe(1);
  expect(p.timeouts).toBe(2);
  expect(p.focus.some(f=>f.area==="clock")).toBe(false);
});

it("FR-14/FR-15 shows practice advice and Stockfish evidence only for supported patterns",()=>{
  vi.stubGlobal("React",React);
  try {
    const report=(n:number)=>renderToStaticMarkup(React.createElement(StyleReport,{
      profile:buildProfile(Array.from({length:n},(_,i)=>row(i)),now),base:"https://lichess.org/"
    }));
    expect(report(2)).not.toContain("Pause at the example");
    const html=report(3);
    expect(html).toContain("Quiet moves first");
    expect(html).toContain("Pause at the example");
    expect(html).toContain("Stockfish preferred Nc6");
    expect(html).toContain("38% confidence");
  } finally { vi.unstubAllGlobals(); }
});
