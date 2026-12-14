"use server";

import {aiProvider,failures,requestAI,worker,type Failure} from "./aiRequests";
import {openingRows,type OpeningRow} from "./repertoire";
import {respond,intents,type Response as CoachResponse,type Context} from "./coach";
import {queue,publicDeck,answer,type PrivateDeck,type Deck,type Verified} from "./personal";
import {execFile} from "node:child_process";
import {randomUUID} from "node:crypto";
import {resolve} from "node:path";
import {historyStore} from "./historyStore";
import {point} from "./progress";
import type {PracticeDay as Day} from "./progress";
import {record} from "./personal";
import {cookies,headers} from "next/headers";
import {api} from "../../api/client";
import {mockedDomains} from "../../mocks/config";
import {readArchive} from "./archive";
import {newBatch,runBatch,snapshot,validateOptions,type Options,type Review,type Batch,type Source,type Snapshot} from "./batch";
import type {PublicPlayer} from "./search";

type Platform=PublicPlayer["platform"];
type Entry={
  training?:{positions:ReturnType<typeof queue>;deck:PrivateDeck;checking?:Promise<PrivateDeck>};
  restoring?:boolean;
  saved?:boolean;
  assisted?:Set<string>;
  owner:string; username:string; platform:Platform; job:Batch; touched:number; working:boolean;
};
type Response=Snapshot|{error:string};
const runtime=globalThis as typeof globalThis & {careerJobs?: Map<string,Entry>};
const jobs=runtime.careerJobs ??= new Map<string,Entry>();
const missing={error:"This analysis has expired. Start a new review."};

async function owner() {
  const req=await headers();
  if (mockedDomains.includes("auth")) {
    if(process.env.NODE_ENV!=="development" || !/^(localhost|127[.]0[.]0[.]1)(:[0-9]+)?$/.test(req.get("host")??"")) return null;
    const jar=await cookies();
    let token=jar.get("chessmind-progress")?.value;
    if(!token || !/^[a-f0-9-]{36}$/.test(token)){
      token=randomUUID();
      jar.set("chessmind-progress",token,{httpOnly:true,sameSite:"strict",path:"/",maxAge:31536000});
    }
    return "local:"+token;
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

function archive(id:string,entry:Entry) {
  if(entry.saved || entry.job.state!=="complete" || !entry.job.results.length) return;
  const {platform,username,job}=entry;
  const store=historyStore(entry.owner);
  store.save({id,platform,username,time:Date.now(),results:job.results,options:job.options});
  if(entry.training) store.saveDeck(id,entry.training.deck);
  entry.saved=true;
}

async function owned(id:string):Promise<Entry|undefined>{
  const user=await owner();
  if(!user) return;
  let entry=jobs.get(id);
  if(!entry){
    const store=historyStore(user);
    const saved=store.read(id);
    if(!saved) return;
    const {results,platform,username,options}=saved;
    const job=newBatch(options);
    Object.assign(job,{results,state:"complete",cursors:[]});
    entry={job,platform,username,owner:user,touched:Date.now(),working:false,saved:true};
    const deck=store.deck(id);
    if(deck) entry.training={positions:queue(results),deck};
    if(jobs.size>=20){
      const older=[...jobs].filter(([,e])=>e.saved && !e.working).sort((a,b)=>a[1].touched-b[1].touched)[0];
      if(older) jobs.delete(older[0]);
    }
    jobs.set(id,entry);
  }
  // A pre-upgrade development job can only be claimed with its existing tab handle.
  if(entry.owner==="local" && user.startsWith("local:")) entry.owner=user;
  if(entry.owner!==user) return;
  entry.touched=Date.now();
  return entry;
}

export async function savedReviews(){
  const user=await owner();
  return user?historyStore(user).list():[];
}

export async function progressReport(id:string){
  const entry=await owned(id);
  if(!entry || entry.job.state!=="complete") return null;
  archive(id,entry);
  return historyStore(entry.owner).progress(entry);
}

export async function changeGoal(id:string,goal:number){
  const entry=await owned(id);
  if(!entry || entry.job.state!=="complete" || !Number.isInteger(goal) || goal<1 || goal>7) return false;
  historyStore(entry.owner).update(entry,t=>{t.goal=goal;});
  return true;
}

export async function setPractice(id:string,index:number,complete:boolean){
  const entry=await owned(id);
  if(!entry || entry.job.state!=="complete" || !Number.isInteger(index) || index<0 || index>6 || typeof complete!=="boolean") return false;
  historyStore(entry.owner).update(entry,t=>{
    const key=id+":"+index;
    if(complete) t.days[key]??=Date.now();
    else delete t.days[key];
  });
  return true;
}

function schedule(id:string,entry:Entry) {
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
    try {archive(id,entry);} catch {entry.saved=false;} // Status retries persistence and reports failure.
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
  schedule(id,entry);
  return {...snapshot(id,job,0),provider:aiProvider()};
}

export async function controlBatch(id:string,action:"status"|"pause"|"resume"|"stop",page=0):Promise<Response> {
  const entry=await owned(id);
  if (!entry || !Number.isSafeInteger(page) || page<0) return missing;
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
    schedule(id,entry);
  }
  try {
    archive(id,entry);
  } catch {
    return {...snapshot(id,job,page),provider:aiProvider(),error:"Review available in memory only. Check server storage and reopen to retry."};
  }
  return {...snapshot(id,job,page),provider:aiProvider()};
}


type MoveReply={answer:string;ai:boolean;exercise?:string|null;line?:string;reason?:string};
let checkingMoves=0;

export async function askMove(fen:string,move:string,question:string):Promise<MoveReply|Failure>{
  if(typeof fen!=="string" || fen.length>100 || typeof move!=="string" || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move)
    || typeof question!=="string" || !question.trim() || question.length>400) return {error:failures.engine};
  const user=await owner();
  if(!user) return {error:failures.engine};
  if(checkingMoves>=2) return {error:"The move coach is busy. Try again shortly."};
  checkingMoves++;
  try {
    const topics=["best","reply","mistake","practice","other"];
    const choice=await requestAI<{topic:string;exercise:string}>(user,"question",{question:question.trim(),topics},
      value=>topics.includes(value.topic) && Object.hasOwn(exercises,value.exercise));
    const result=await worker<MoveReply>("move",{fen,move,choice:"error" in choice?null:choice},
      value=>typeof value.answer==="string" && typeof value.ai==="boolean" && typeof value.line==="string");
    if("error" in result) return result;
    return {...result,reason:"error" in choice?choice.error:undefined};
  } finally {checkingMoves--;}
}

export async function coachPlan(id:string):Promise<Day[]|Failure|null> {
  const entry=await owned(id);
  if (!entry || entry.job.state!=="complete") return null;
  const saved=historyStore(entry.owner).training(entry).plans?.[id];
  if(saved) return saved;
  if (!aiProvider()) return {error:failures.missing};
  const profile=snapshot(id,entry.job,0).profile;
  const priorities=profile.focus.slice(0,3).map(({area,affected,eligible,confidence})=>
    ({area,affected,eligible,confidence}));
  if (!priorities.length) return null;
  const facts={games:profile.games,style:profile.style?.label,priorities};
  const plan=await requestAI<Day[]>(entry.owner,"plan",facts,days=>Array.isArray(days) && days.length===7 &&
    days.every(d=>priorities.some(p=>p.area===d.area) && Object.hasOwn(exercises,d.exercise)));
  if (!("error" in plan)) historyStore(entry.owner).update(entry,t=>{(t.plans??={})[id]=plan;});
  return plan;
}

export async function personalDeck(id:string,advance=false):Promise<Deck> {
  const entry=await owned(id);
  const deck=publicDeck(await getDeck(id,advance,entry));
  if(entry && !deck.error) deck.progress=historyStore(entry.owner).training(entry).progress;
  return deck;
}

export async function puzzleMove(id:string,key:string,history:string[],action:string,level=0,practiceOnly=false) {
  const entry=await owned(id);
  if(!entry || !Array.isArray(history)) return null;
  const puzzle=entry.training?.deck.puzzles.find(p=>p.key===key);
  if(!puzzle) return null;
  entry.touched=Date.now();
  const result=answer(puzzle,history,action,level);
  if(practiceOnly) return result;
  const assisted=entry.assisted??=new Set<string>();
  if(result.kind==="hint" || result.kind==="wrong") assisted.add(key);
  if(result.kind==="done"){
    const won=action!=="show" && !assisted.has(key);
    const at=Date.now();
    historyStore(entry.owner).update(entry,t=>{
      t.attempts.push({key,at,won,themes:puzzle.themes,opponent:puzzle.game.opponent,number:puzzle.number});
      t.progress=record(t.progress,key,won,at);
    });
    assisted.delete(key);
  }
  return result;
}

async function getDeck(id:string,advance:boolean,entry?:Entry):Promise<PrivateDeck> {
  if (!entry || entry.job.state!=="complete") {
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
        const puzzles=puzzle?[...deck.puzzles,{...puzzle,game,key:game.id+"-"+candidate.number}]:deck.puzzles;
        const next={...deck,puzzles,checked:deck.checked+1};
        historyStore(entry.owner).saveDeck(id,next);
        Object.assign(deck,next);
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
export async function askReview(id:string,input:string,previous?:Context,ai=false):
Promise<(CoachResponse & {mode:"local"|"ai"|"fallback";reason?:string})|{error:string}> {
  const entry=await owned(id);
  if(!entry || entry.job.state!=="complete") return missing;
  if(typeof input!=="string" || !input.trim() || input.length>400) return {error:"Ask a question in 400 characters or fewer."};
  if(previous && (!intents.includes(previous.topic) || !Number.isSafeInteger(previous.offset) || previous.offset<0 ||
    [previous.side,previous.format,previous.opponent].some(v=>v!==undefined && (typeof v!=="string" || v.length>40)) ||
    (previous.number!==undefined && !Number.isSafeInteger(previous.number)))) return {error:"Clear the chat to start again."};
  entry.touched=Date.now();
  let interpretation:Interpretation|null=null;
  let reason:string|undefined;
  if(ai===true && aiProvider()) {
    const result=await requestAI<Interpretation>(entry.owner,"question",{question:input.trim(),previous:previous?.topic,topics:intents},
      value=>intents.includes(value.topic) && Object.hasOwn(exercises,value.exercise));
    if("error" in result) reason=result.error;
    else interpretation=result;
  } else if(ai) reason=failures.missing;
  const response=respond(entry.job.results,input,previous,interpretation?.topic);
  if(interpretation && response.advice) response.advice+=" "+exercises[interpretation.exercise];
  return {...response,reason,mode:interpretation?"ai":ai?"fallback":"local"};
}

type OpeningReport={rows:OpeningRow[];missing:number;error?:string};
function extractLines(openings:string[]) {
  return new Promise<string[][]>((accept,reject)=>{
    const child=execFile("python",["-m","app.engine.bulk"],{
      cwd:resolve(process.cwd(),"../backend"),timeout:45000,windowsHide:true,maxBuffer:262144,
    },(error,stdout)=>{
      if(error) return reject(error);
      try {accept(JSON.parse(stdout));} catch {reject(new Error("Invalid opening response"));}
    });
    child.stdin?.on("error",reject);
    child.stdin?.end(JSON.stringify({openings}));
  });
}

export async function getRepertoire(id:string,restore=false):Promise<OpeningReport>{
  const entry=await owned(id);
  if(!entry || entry.job.state!=="complete") return {...missing,rows:[],missing:0};
  const {job,username,platform}=entry;
  const report=(error?:string)=>({
    rows:openingRows(job.results),missing:job.results.filter(r=>!r.openingMoves).length,error,
  });
  if(!restore) return report();
  if(entry.restoring) return report("Move recovery is already running. Try again shortly.");
  entry.restoring=true;
  try {
    // Fetch only one public archive page per call. The client can stop between pages.
    const absent=job.results.filter(r=>!r.openingMoves).sort((a,b)=>b.game.time-a.game.time);
    if(!absent.length) return report();
    const latest=absent[0].game.time;
    const month=(t:number)=>new Date(t).toISOString().slice(0,7).replace("-","/");
    const lichess=platform==="lichess";
    const page=await readArchive(platform,username,lichess?String(latest+1):month(latest),100);
    if("error" in page) return report(page.error);
    const source=new Map(page.games.map(g=>[g.id,g]));
    const oldest=page.games.at(-1)?.time??latest;
    const targets=absent.filter(({game})=>lichess?game.time>=oldest:month(game.time)===month(latest)).slice(0,100);
    const lines=await extractLines(targets.map(({game})=>{
      const match=source.get(game.id);
      return match?.color===game.color && match.time===game.time ? match.pgn??"" : "";
    }));
    const recovered=new Map(targets.map((r,i)=>[r.game.id,lines[i]]));
    const results=job.results.map(r=>recovered.has(r.game.id)?{...r,openingMoves:recovered.get(r.game.id)}:r);
    const store=historyStore(entry.owner);
    const saved=store.read(id);
    if(!saved) return report("Save the review before restoring moves.");
    store.save({...saved,results});
    job.results=results;
    return report();
  } catch {
    return report("Could not restore opening moves. Check the archive and try again.");
  } finally {entry.restoring=false;}
}

export async function trainingSource(id:string){
  const entry=await owned(id);
  if(!entry || entry.job.state!=="complete") return null;
  const rows=entry.job.results;
  const candidates=queue(rows).slice(0,150).map(({fen,played,game,number,loss,missed})=>({
    fen,played,number,loss,missed,key:game.id+"-"+number,opponent:game.opponent,color:game.color
  }));
  const deck=await getDeck(id,false,entry);
  const games=rows.filter(r=>r.game.standard).map(r=>({...point(r),clock:r.game.result==="loss"&&!!r.game.timeout}));
  return {games,candidates,openings:openingRows(rows).filter(r=>r.moves.length),
    deck:publicDeck(deck),provider:aiProvider(),profile:snapshot(id,entry.job,0).profile};
}

export type Trial={played:string;best:string;reply:string;fen:string;end:string;loss:number;
  missed:boolean;good:boolean;line:string;continuation:string;label:string};
export async function trainMove(fen:string,action:string,target=""){
  if(typeof fen!=="string" || fen.length>100 || typeof action!=="string" ||
    !/^(hint[123]|[a-h][1-8][a-h][1-8][qrbn]?)$/.test(action) || typeof target!=="string" ||
    target.length>12 || !await owner()) return {error:"Choose a legal move."};
  if(checkingMoves>=2) return {error:"Stockfish is busy. Try again shortly."};
  checkingMoves++;
  try{
    return await worker<Trial|{hint:string;arrow?:string}>("train",{fen,action,target},
      result=>"hint" in result?typeof result.hint==="string":typeof result.fen==="string");
  }finally{checkingMoves--;}
}
