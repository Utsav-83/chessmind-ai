import {expect,it} from "vitest";
import {adaptive,score,streak,openingSet,stats,dayKey,type Attempt} from "./training";
import type {PersonalPuzzle} from "../insights/personal";
import type {OpeningRow} from "../insights/repertoire";
const now=new Date(2026,11,14,16).getTime();
const attempt=(key:string,won:boolean,at=now):Attempt=>({key,won,at,mode:"puzzles",seconds:23,theme:"fork"});
it("FR-15 prioritizes failed puzzles after ten minutes, spaces wins and avoids repeats",()=>{
  const puzzles=["a","b","c"].map((key,i)=>({key,difficulty:["medium","hard","easy"][i]})) as PersonalPuzzle[];
  const history=[attempt("b",false,now-601000),attempt("a",true)];
  expect(adaptive(puzzles,history,now).map(p=>p.key)).toEqual(["b","c"]);
  expect(adaptive(puzzles,[attempt("a",true),attempt("b",false)],now).map(p=>p.key)).toEqual(["c"]);
  expect(adaptive(puzzles,[attempt("d",true),attempt("e",true),attempt("f",true)],now)[0].key).toBe("b");
});
it("FR-16 counts distinct days, accuracy, reaction time and recurring themes",()=>{
  const rows=[attempt("a",false,now-86400000),attempt("b",false),attempt("c",true)];
  expect(score(rows)).toBe(33);
  expect(streak(rows,now)).toBe(2);
  expect(dayKey(now)).toBe("2026-12-14");
  expect(stats(rows,now)).toMatchObject({weak:"fork",today:2,seconds:23});
  expect(score([])).toBeNull();
});
it("FR-14 opening sets keep color and opening separate and rotate opponents",()=>{
  const lines=["a","b","c"].map((id,i)=>({game:{id,color:i===2?"Black":"White",opening:"Game"},moves:["e4",i?"e5":"c5"]})) as OpeningRow[];
  expect(openingSet(lines,"White","Game",1).map(r=>r.game.id)).toEqual(["b","a"]);
  expect(openingSet(lines,"Black","Other",0)).toEqual([]);
});

it("FR-15 compares active weeks by format without inventing missing endgames",async()=>{
  const {gameWeeks}=await import("./training");
  const games=[0,1,9].map((days,i)=>({time:now-days*86400000,format:i===1?"Blitz":"Rapid",
    blunders:i,result:"loss",clock:true,areas:[[4,1],[0,0],[i,0],[2,1],[0,0],[0,0]]}));
  const weeks=gameWeeks(games as unknown as Parameters<typeof gameWeeks>[0],"Rapid");
  expect(weeks.map(w=>w.blunders)).toEqual([0,2]);
  expect(weeks[1]).toMatchObject({endGames:1,endWins:0});
  expect(weeks[0]).toMatchObject({endGames:0,clock:1,areas:{opening:25,end:null,tactics:50}});
});
