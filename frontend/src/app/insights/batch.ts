import type {Candidate} from "./personal";
import {buildProfile,type Profile,type Signals} from "./profile";
import type {Game} from "./historyData";

export const DEFAULT_COUNT=25;
export type Options={count:number|null; from?:string; to?:string};
export type Source=Game & {pgn:string};
type Score={cp:number}|{mate_in:number}|{result:string};
type Moment={number:number; played:string; best:string; line:string; loss:number; label:string;
  before:Score; after:Score; missed:boolean; depth:number};
export type OpeningError=Pick<Moment,"number"|"played"|"best"|"line"|"loss">;
export type Review={openingMoves?:string[];openingErrors?:OpeningError[];candidates?:Candidate[];signals?:Signals;engine:string; moves:number; loss:number; mistakes:number; inaccuracies:number;
  blunders:number; missed:number; moments:Moment[]};
export type Result=Review & {game:Game};
type State="running"|"pausing"|"paused"|"complete"|"failed"|"cancelled";
export type Batch={
  state:State; options:Options; cursors:string[]; pending:Source[]; results:Result[];
  seen:Set<string>; skipped:number; error?:string; current?:string;
};
export type Snapshot={
  provider?:'NVIDIA';
  profile:Profile;
  id:string; state:State; options:Options; current?:string; error?:string; skipped:number;
  completed:number; results:Result[]; page:number;
  totals:Pick<Review,"moves"|"loss"|"mistakes"|"inaccuracies"|"blunders"|"missed">;
};

function validDate(s:string) {
  return typeof s==="string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(Date.parse(s))
    && new Date(s).toISOString().slice(0,10)===s;
}
export function validateOptions(o:Options) {
  return !!o && (o.count===null || (Number.isSafeInteger(o.count) && o.count>0))
    && (!o.from || validDate(o.from)) && (!o.to || validDate(o.to))
    && (!o.from || !o.to || o.from<=o.to);
}

export function selectGames(rows:Source[],options:Options,seen:Set<string>) {
  const min=options.from?Date.parse(options.from):0;
  const end=options.to?Date.parse(options.to)+86400000:Infinity;
  const selected:Source[]=[];
  for (const game of [...rows].sort((a,b)=>b.time-a.time)) {
    if (!game.standard || !game.pgn?.trim() || seen.has(game.id) || game.time<min || game.time>=end) continue;
    selected.push(game);
    seen.add(game.id);
    if (selected.length===options.count) break;
  }
  return selected;
}

export function newBatch(options:Options):Batch {
  return {state:"running",options,cursors:[""],pending:[],results:[],seen:new Set(),skipped:0};
}

type ReadPage=(cursor:string)=>Promise<{games:Source[];next:string[];skipped:number}|{error:string}>;
export async function runBatch(job:Batch,read:ReadPage,analyze:(game:Source)=>Promise<Review|null>) {
  const state=()=>job.state;
  job.state="running";
  job.error=undefined;
  try {
    while (state()==="running") {
      if (job.results.length===job.options.count || (!job.pending.length && !job.cursors.length)) {
        job.state="complete";
        job.pending=[];
        job.seen.clear();
        return;
      }
      if (!job.pending.length) {
        job.current="Reading public games…";
        const page=await read(job.cursors[0]);
        if (state()==="cancelled") return;
        if ("error" in page) {
          job.error=page.error;
          job.state="failed";
          return;
        }
        job.cursors.shift();
        job.cursors.push(...page.next);
        job.skipped+=page.skipped;
        // Keep spares in case a PGN is truncated, empty or has illegal moves.
        job.pending=selectGames(page.games,{...job.options,count:null},job.seen);
        if (job.options.from && page.games.length && page.games.every(g=>g.time<Date.parse(job.options.from!)))
          job.cursors=[];
        continue;
      }
      const next=job.pending[0];
      job.current="Analyzing vs "+next.opponent+" · "+next.format;
      const review=await analyze(next);
      if (state()==="cancelled") return;
      job.pending.shift();
      if (!review) {job.skipped++;continue;}
      const game:Game & {pgn?:string}={...next};
      delete game.pgn;
      job.results.push({...review,game});
    }
    if (state()==="pausing") job.state="paused";
  } catch {
    if (state()!=="cancelled") {
      job.state="failed";
      job.error="Analysis interrupted. Check Stockfish and retry to continue from this game.";
    }
  } finally {
    job.current=undefined;
    if (state()==="cancelled") job.pending=[];
  }
}

export const pageSize=10;
export function snapshot(id:string,job:Batch,page:number):Snapshot {
  const {state,options,current,error,skipped,results}=job;
  const totals={moves:0,loss:0,mistakes:0,inaccuracies:0,blunders:0,missed:0};
  for (const row of results) {
    totals.moves+=row.moves;
    totals.loss+=row.loss;
    totals.mistakes+=row.mistakes;
    totals.inaccuracies+=row.inaccuracies;
    totals.blunders+=row.blunders;
    totals.missed+=row.missed;
  }
  return {id,state,options,current,error,skipped,profile:buildProfile(results),completed:results.length,totals,page,
    results:results.slice(page*pageSize,(page+1)*pageSize).map(row=>({...row,candidates:undefined}))};
}

export function estimatedAccuracy(row:{moves:number;loss:number}) {
  return row.moves ? Math.max(0,Math.min(100,103.1668*Math.exp(-0.04354*row.loss/row.moves)-3.1669)).toFixed(1)+"%" : "—";
}
