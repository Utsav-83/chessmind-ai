"use server";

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
type Entry={plan?:Promise<Day[]|null>;owner:string; username:string; platform:Platform; job:Batch; touched:number; working:boolean};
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
