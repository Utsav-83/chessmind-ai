import {expect,it} from "vitest";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {historyStore} from "./historyStore";
import {metrics,trainingStats,emptyTraining,point} from "./progress";
import type {Result} from "./batch";

const date=Date.UTC(2026,11,7);
function row(i:number,format="Blitz"):Result {
  return {game:{id:String(i),time:date+i*86400000,format,rating:1500+i,rated:true,standard:true,result:"win"},
    moves:20,loss:i===0?200:20,blunders:i===0?3:0,signals:{areas:{middle:{moves:10,errors:i===0?2:1}}}} as Result;
}
it("FR-16 separates rating pools, compares equal groups, and aggregates UTC weeks by game date",()=>{
  const result=metrics([row(0),row(1),row(2),row(7),row(8,"Rapid")].map(point),"Blitz");
  expect(result.games).toHaveLength(4);
  expect(result.weeks.map(w=>w.games)).toEqual([1,3]);
  expect(result.size).toBe(2);
  expect(result.recent!.accuracy).toBeGreaterThan(result.before!.accuracy);
  expect(result.recent!.areas.middle).toBe(10);
  expect(result.before!.areas.middle).toBe(15);
  expect(result.recent!.areas.end).toBeNull();
  expect(metrics([point(row(0))],"Blitz").before).toBeNull();
});
it("FR-16 counts distinct training days and resets broken streaks",()=>{
  const data=emptyTraining();
  data.days={one:date,two:date,three:date+86400000};
  data.attempts.push({key:"a",at:date+2*86400000,won:true,themes:["fork"],opponent:"player",number:12});
  const stats=trainingStats(data,date+2*86400000);
  expect(stats.streak).toBe(3);
  expect(stats.weekDays).toBe(3);
  expect(trainingStats(data,date+4*86400000).streak).toBe(0);
  expect(trainingStats(data,date+7*86400000).weekDays).toBe(0);
});
it("FR-16 restores reports, goals and decks after reopening, isolates owners and deduplicates overlapping games",()=>{
  const dir=mkdtempSync(join(tmpdir(),"chessmind-progress-"));
  try {
    const id=randomUUID(),store=historyStore("alice",dir);
    const player={username:"Tester",platform:"lichess" as const};
    store.save({id,...player,time:date,options:{count:2},results:[row(0),row(1)]});
    store.save({id:randomUUID(),...player,time:date+1,options:{count:2},results:[row(1),row(2)]});
    store.saveDeck(id,{checked:1,total:2,puzzles:[],legacy:false});
    store.update(player,t=>{t.goal=5;});
    const restored=historyStore("alice",dir);
    expect(restored.read(id)?.results).toHaveLength(2);
    expect(restored.deck(id)?.checked).toBe(1);
    expect(restored.progress({...player,username:"tester"}).games).toHaveLength(3);
    expect(restored.progress({...player,platform:"chess_com"}).games).toHaveLength(0);
    expect(restored.training(player).goal).toBe(5);
    expect(historyStore("bob",dir).read(id)).toBeUndefined();
    expect(historyStore("bob",dir).list()).toEqual([]);
    expect(restored.read("../escape")).toBeUndefined();
  } finally {rmSync(dir,{recursive:true,force:true});}
});

it("FR-16 separates unassisted theme history by UTC week and excludes unrated ratings",()=>{
  const t=emptyTraining();
  const attempt={key:"a",at:date,won:false,themes:["fork"],opponent:"other",number:12};
  t.attempts.push(attempt,{...attempt,at:date+7*86400000,won:true});
  expect(trainingStats(t,date+7*86400000).themes[0][1]).toMatchObject({thisWeek:1,lastWeek:0});
  const g=row(0);
  g.game.rated=false;
  expect(point(g).rating).toBeNull();
});
