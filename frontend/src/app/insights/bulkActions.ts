"use server";

import {respond,intents,type Response as CoachResponse,type Context} from "./coach";
import {queue,publicDeck,answer,type PrivateDeck,type Deck,type Verified} from "./personal";
import {execFile} from "node:child_process";
import {randomUUID} from "node:crypto";
import {resolve} from "node:path";
import {headers} from "next/headers";
import {api} from "../../api/client";
import {mockedDomains} from "../../mocks/config";
import {readArchive} from "./archive";
import {newBatch,runBatch,snapshot,validateOptions,type Options,type Review,type Batch,type Source,type Snapshot} from "./batch";
import type {PublicPlayer} from "./search";

type Platform=PublicPlayer["platform"];
type Entry={
  training?:{positions:ReturnType<typeof queue>;deck:PrivateDeck;checking?:Promise<PrivateDeck>};
  plan?:Promise<Day[]|null>;
  asking?:boolean;
  owner:string; username:string; platform:Platform; job:Batch; touched:number; working:boolean;
};
type Response=Snapshot|{error:string};
const runtime=globalThis as typeof globalThis & {careerJobs?: Map<string,Entry>};
const jobs=runtime.careerJobs ??= new Map<string,Entry>();
const missing={error:"This analysis has expired. Start a new review."};

async function owner() {
  const req=await headers();
  if (mockedDomains.includes("auth")) {
    return process.env.NODE_ENV==="development" && /^(localhost|127[.]0[.]0[.]1)(:[0-9]+)?$/.test(req.get("host")??"")
      ? "local" : null;
  }
  const value=await api<{user:{id:string}}>("/api/v1/auth/me",{
    headers:{cookie:req.get("cookie")??""},cache:"no-store",
  });
  return value.user.id;
}

function analyze(game:Source) {
  return new Promise<Review|null>((accept,reject)=>{
    const child=execFile("python",["-m","app.engine.bulk"],{
      cwd:resolve(process.cwd(),"../backend"),timeout:300000,windowsHide:true,maxBuffer:262144,
    },(error,stdout)=>{
      if (error) return reject(error);
      try {accept(JSON.parse(stdout));} catch {reject(new Error("Invalid worker response"));}
    });
    child.stdin?.on("error",reject);
    child.stdin?.end(JSON.stringify({pgn:game.pgn,color:game.color}));
  });
}

function schedule(entry:Entry) {
  const {job,platform,username}=entry;
  entry.working=true;
  const read=async(cursor:string)=>{
    const limit=Math.min(300,Math.max(25,(job.options.count??300)-job.results.length));
    const page=await readArchive(platform,username,cursor,limit);
    if ("error" in page) return page;
    if (!cursor && platform==="chess_com") {
      const {from,to}=job.options;
      page.next=page.next.filter(month=>{
        const key=month.replace("/","-");
        return (!from || key>=from.slice(0,7)) && (!to || key<=to.slice(0,7));
      });
    }
    return {...page,games:page.games.filter((g):g is Source=>!!g.pgn)};
  };
  void runBatch(job,read,analyze).finally(()=>{
    entry.working=false;
    entry.touched=Date.now();
  });
}

function available(user:string) {
  const active=[...jobs.values()].filter(item=>item.working);
  return active.length<2 && active.every(item=>item.owner!==user);
}
const busy={error:"Another analysis is running. Pause it or wait for it to finish."};

export async function startBatch(platform:Platform,username:string,options:Options):Promise<Response> {
  const user=await owner();
  if (!user) return {error:"Sign in to analyze games."};
  if (!process.env.STOCKFISH_PATH) return {error:"Stockfish is unavailable. Set STOCKFISH_PATH on the server."};
  if ((platform!=="chess_com" && platform!=="lichess") || typeof username!=="string" ||
      !/^[a-z0-9_-]{2,30}$/i.test(username) || !validateOptions(options))
    return {error:"Check the player, count and dates."};
  for (const [id,item] of jobs) {
    if (!item.working && Date.now()-item.touched>86400000) jobs.delete(id);
  }
  if (!available(user)) return busy;
  if (jobs.size>=20) {
    const oldest=[...jobs].filter(([,item])=>!item.working).sort((a,b)=>a[1].touched-b[1].touched)[0];
    if (oldest) jobs.delete(oldest[0]);
  }
  const id=randomUUID();
  const job=newBatch(options);
  if (platform==="lichess" && options.to) {
    const until=Math.min(Date.now(),Date.parse(options.to)+86400000-1);
    if (until>0) job.cursors=[String(until)];
  }
  const entry={owner:user,username,platform,job,touched:Date.now(),working:false};
  jobs.set(id,entry);
  schedule(entry);
  return snapshot(id,job,0);
}

export async function controlBatch(id:string,action:"status"|"pause"|"resume"|"stop",page=0):Promise<Response> {
  const entry=jobs.get(id);
  if (!entry || entry.owner!==await owner() || !Number.isSafeInteger(page) || page<0) return missing;
  const {job}=entry;
  entry.touched=Date.now();
  if (action==="pause" && job.state==="running") job.state="pausing";
  if (action==="stop" && job.state!=="complete") {
    job.state="cancelled";
    job.error=undefined;
    if (!entry.working) job.pending=[];
  }
  if (action==="resume" && (job.state==="failed" || job.state==="paused")) {
    if (!available(entry.owner)) return busy;
    schedule(entry);
  }
  return snapshot(id,job,page);
}

type Day={area:Snapshot["profile"]["focus"][number]["area"];exercise:"compare"|"recall"|"reflect"|"apply"};

export async function coachPlan(id:string):Promise<Day[]|null> {
  const entry=jobs.get(id);
  if (!entry || entry.owner!==await owner() || entry.job.state!=="complete") return null;
  if (process.env.LLM_PROVIDER?.toLowerCase()!=="openai" || !process.env.LLM_API_KEY) return null;
  if (entry.plan) return entry.plan;
  const profile=snapshot(id,entry.job,0).profile;
  const priorities=profile.focus.slice(0,3).map(({area,affected,eligible,confidence})=>
    ({area,affected,eligible,confidence}));
  if (!priorities.length) return null;
  const facts={games:profile.games,style:profile.style?.label,priorities};
  entry.plan=new Promise<Day[]|null>(accept=>{
    const child=execFile("python",["-m","app.services.practice_plan"],{
      cwd:resolve(process.cwd(),"../backend"),timeout:20000,windowsHide:true,maxBuffer:16384,
    },(error,stdout)=>{
      if (error) return accept(null);
      try {
        const days=JSON.parse(stdout);
        accept(Array.isArray(days) && days.length===7 ? days : null);
      } catch {accept(null);}
    });
    child.stdin?.on("error",()=>accept(null));
    child.stdin?.end(JSON.stringify(facts));
  });
  const plan=await entry.plan;
  if (!plan) delete entry.plan;
  return plan;
}

export async function personalDeck(id:string,advance=false):Promise<Deck> {
  return publicDeck(await getDeck(id,advance));
}

export async function puzzleMove(id:string,key:string,history:string[],action:string,level=0) {
  const entry=jobs.get(id);
  if(!entry || entry.owner!==await owner() || !Array.isArray(history)) return null;
  const puzzle=entry.training?.deck.puzzles.find(p=>p.key===key);
  if(!puzzle) return null;
  entry.touched=Date.now();
  return answer(puzzle,history,action,level);
}

async function getDeck(id:string,advance:boolean):Promise<PrivateDeck> {
  const entry=jobs.get(id);
  if (!entry || entry.owner!==await owner() || entry.job.state!=="complete") {
    return {puzzles:[],checked:0,total:0,legacy:false,error:"Reopen a completed review in Player Insights."};
  }
  entry.touched=Date.now();
  if (!entry.training) {
    const positions=queue(entry.job.results);
    entry.training={positions,deck:{puzzles:[],checked:0,total:positions.length,
      legacy:entry.job.results.some(r=>!r.candidates)}};
  }
  const training=entry.training;
  const {deck,positions}=training;
  if (!advance || deck.checked>=positions.length) return deck;
  if (training.checking) return training.checking;
  if (!available(entry.owner)) return {...deck,error:"Another analysis is running. Retry when it finishes."};
  const {game,...candidate}=positions[deck.checked];
  entry.working=true;
  training.checking=new Promise<PrivateDeck>((accept,reject)=>{
    const child=execFile("python",["-m","app.engine.personal_puzzles"],{
      cwd:resolve(process.cwd(),"../backend"),timeout:180000,windowsHide:true,maxBuffer:32768,
    },(error,stdout)=>{
      if(error) return reject(error);
      try {
        const puzzle:Verified|null=JSON.parse(stdout);
        if(puzzle) deck.puzzles.push({...puzzle,game,key:game.id+"-"+candidate.number});
        deck.checked++;
        accept(deck);
      } catch {reject(new Error("Invalid puzzle response"));}
    });
    child.stdin?.on("error",reject);
    child.stdin?.end(JSON.stringify(candidate));
  }).catch(()=>({...deck,error:"Stockfish verification was interrupted. Retry this position."}))
    .finally(()=>{entry.working=false;training.checking=undefined;});
  return training.checking;
}

const exercises={
  compare:"Write down two candidate moves before checking Stockfish.",
  recall:"Hide the answer and try the position again tomorrow.",
  reflect:"Write one question to ask yourself before making a similar decision.",
  apply:"Play a practice game and mark one moment when you applied this lesson.",
};
type Interpretation={topic:Context["topic"];exercise:keyof typeof exercises};
function interpretQuestion(question:string,previous?:Context) {
  return new Promise<Interpretation|null>(accept=>{
    const child=execFile("python",["-m","app.services.review_coach"],{
      cwd:resolve(process.cwd(),"../backend"),timeout:20000,windowsHide:true,maxBuffer:8192,
    },(error,stdout)=>{
      if(error) return accept(null);
      try {
        const data=JSON.parse(stdout);
        accept(data && intents.includes(data.topic) && Object.hasOwn(exercises,data.exercise)?data:null);
      } catch {accept(null);}
    });
    child.stdin?.on("error",()=>accept(null));
    child.stdin?.end(JSON.stringify({question,previous:previous?.topic,topics:intents}));
  });
}

export async function askReview(id:string,input:string,previous?:Context,ai=false):
Promise<(CoachResponse & {mode:"local"|"ai"|"fallback"})|{error:string}> {
  const entry=jobs.get(id);
  if(!entry || entry.owner!==await owner() || entry.job.state!=="complete") return missing;
  if(typeof input!=="string" || !input.trim() || input.length>400) return {error:"Ask a question in 400 characters or fewer."};
  if(previous && (!intents.includes(previous.topic) || !Number.isSafeInteger(previous.offset) || previous.offset<0 ||
    [previous.side,previous.format,previous.opponent].some(v=>v!==undefined && (typeof v!=="string" || v.length>40)) ||
    (previous.number!==undefined && !Number.isSafeInteger(previous.number)))) return {error:"Clear the chat to start again."};
  entry.touched=Date.now();
  let interpretation:Interpretation|null=null;
  if(ai===true && process.env.LLM_PROVIDER?.toLowerCase()==="openai" && process.env.LLM_API_KEY) {
    if(entry.asking) return {error:"Wait for your previous question to finish."};
    entry.asking=true;
    try {interpretation=await interpretQuestion(input.trim(),previous);}
    finally {entry.asking=false;}
  }
  const response=respond(entry.job.results,input,previous,interpretation?.topic);
  if(interpretation && response.advice) response.advice+=" "+exercises[interpretation.exercise];
  return {...response,mode:interpretation?"ai":ai?"fallback":"local"};
}
