// @vitest-environment node
import {expect,it,vi} from "vitest";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomUUID} from "node:crypto";
import {historyStore} from "./historyStore";
import {coachPlan,savedReviews,controlBatch,progressReport,setPractice,changeGoal,puzzleMove,personalDeck} from "./bulkActions";
import type {Result} from "./batch";
import type {Verified} from "./personal";

const auth=vi.hoisted(()=>({id:"Alice"}));
vi.mock("../../mocks/config",()=>({mockedDomains:[]}));
vi.mock("next/headers",()=>({headers:async()=>new Headers()}));
vi.mock("../../api/client",()=>({api:async()=>({user:auth})}));
it("FR-16 reopens a cold report, records practice and blocks another user from reading or editing it",async()=>{
  const root=mkdtempSync(join(tmpdir(),"chessmind-activity-"));
  vi.stubEnv("CHESSMIND_PROGRESS_DIR",root);
  try {
    const id=randomUUID();
    const store=historyStore(auth.id);
    const player={username:"tester",platform:"lichess" as const};
    const game={id:"abcdefgh",standard:true,time:1,opponent:"Friend",format:"Rapid",color:"Black"};
    store.save({...player,id,time:1,options:{count:1},results:[{game,moves:2,loss:0,moments:[],candidates:[]} as unknown as Result]});
    store.saveDeck(id,{puzzles:[{game,key:"k",number:2,themes:["fork"],line:["d8h4"],hints:[["queen"]]} as unknown as Verified],
      total:1,checked:1,legacy:false});
    expect(await savedReviews()).toHaveLength(1);
    expect(await controlBatch(id,"status")).toMatchObject({completed:1});
    expect(await changeGoal(id,0)).toBe(false);
    expect(await changeGoal(id,5)).toBe(true);
    expect(await setPractice(id,0,true)).toBe(true);
    await puzzleMove(id,"k",[],"hint",1);
    await puzzleMove(id,"k",[],"d8h4");
    expect((await personalDeck(id)).progress?.k.streak).toBe(0);
    const report=await progressReport(id);
    expect(report?.training.attempts).toMatchObject([{won:false}]);
    expect(report?.training.days[id+":0"]).toBeGreaterThan(0);
    expect(report?.training.goal).toBe(5);
    const days=Array.from({length:7},()=>({area:"tactics" as const,exercise:"compare" as const}));
    store.update(player,t=>{t.plans={[id]:days};});
    vi.stubEnv("NVIDIA_API_KEY","");
    expect(await coachPlan(id)).toEqual(days);
    auth.id="Bob";
    expect(await coachPlan(id)).toBeNull();
    expect(await savedReviews()).toEqual([]);
    expect(await progressReport(id)).toBeNull();
    expect(await changeGoal(id,4)).toBe(false);
    expect(await controlBatch(id,"status")).toHaveProperty("error");
    expect(await puzzleMove(id,"k",[],"show")).toBeNull();
  } finally {auth.id="Alice";vi.unstubAllEnvs();rmSync(root,{recursive:true,force:true});}
});
