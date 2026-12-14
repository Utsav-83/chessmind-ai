// @vitest-environment node
import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {askMove} from "./bulkActions";

const state=vi.hoisted(()=>({owner:"Alice",failure:"",remote:0,local:0}));
vi.mock("next/headers",()=>({headers:async()=>new Headers()}));
vi.mock("../../mocks/config",()=>({mockedDomains:[]}));
vi.mock("../../api/client",()=>({api:async()=>({user:{id:state.owner}})}));
vi.mock("node:child_process",()=>({execFile:vi.fn((cmd,args,opts,callback)=>({
  stdin:{on:vi.fn(),end:(input:string)=>{
    const data=JSON.parse(input);
    if(args.at(-1)==="move"){
      state.local++;
      callback(null,JSON.stringify({answer:data.move,line:"1. e4",ai:!!data.choice}));
    }else{
      state.remote++;
      if(state.failure==="killed") return callback({killed:true},"");
      callback(null,JSON.stringify(state.failure?{error:state.failure}:{topic:"reply",exercise:"recall"}));
    }
  }}
}))}));

const fen="rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const ask=(question="Why?",move="e2e4")=>askMove(fen,move,question);
beforeEach(()=>{
  vi.useFakeTimers();
  vi.stubEnv("NVIDIA_API_KEY","test-only");
  vi.stubEnv("NVIDIA_MODEL",expect.getState().currentTestName);
  Object.assign(state,{owner:"Alice",failure:"",remote:0,local:0});
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.clearAllMocks();});

it("FR-17 shares identical requests, rechecks moves locally and isolates users and expiry",async()=>{
  const replies=await Promise.all([ask(),ask("Why?","d2d4")]);
  expect(replies).toMatchObject([{answer:"e2e4",ai:true},{answer:"d2d4",ai:true}]);
  await ask();
  expect(state.remote).toBe(1);
  expect(state.local).toBe(3);
  state.owner="Bob";
  await ask();
  expect(state.remote).toBe(2);
  vi.advanceTimersByTime(601000);
  await ask();
  expect(state.remote).toBe(3);
});

it("FR-07 rate limit pauses requests for a minute, then allows recovery",async()=>{
  state.failure="limit";
  expect(await ask()).toMatchObject({ai:false,reason:expect.stringMatching(/limit/i)});
  state.failure="";
  expect(await ask("Another?")).toMatchObject({ai:false});
  expect(state.remote).toBe(1);
  vi.advanceTimersByTime(61000);
  expect(await ask()).toMatchObject({ai:true});
  expect(state.remote).toBe(2);
});

it("FR-17 a worker timeout leaves Stockfish usable and does not cache failure",async()=>{
  state.failure="killed";
  expect(await ask()).toMatchObject({ai:false,reason:expect.stringMatching(/timed out/)});
  state.failure="";
  expect(await ask()).toMatchObject({ai:true});
  expect(state.remote).toBe(2);
});

it("FR-17 missing NVIDIA key stays local even with another cloud configured",async()=>{
  vi.stubEnv("NVIDIA_API_KEY","");
  vi.stubEnv("LLM_PROVIDER","openai");
  vi.stubEnv("LLM_API_KEY","test-only");
  expect(await ask()).toMatchObject({ai:false});
  expect(state.remote).toBe(0);
});
