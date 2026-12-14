"use client";

import {ChessLoader} from "../../components/ChessLoader";
import {useCallback,useEffect,useRef,useState,type FormEvent} from "react";
import {OpeningPanel} from "./OpeningPanel";
import {ReviewCoach} from "./ReviewCoach";
import {PersonalTraining} from "./PersonalTraining";
import {StyleReport} from "./StyleReport";
import {ProgressPanel} from "./ProgressPanel";
import Link from "next/link";
import {Cpu} from "lucide-react";
import {controlBatch,startBatch} from "./bulkActions";
import {DEFAULT_COUNT,estimatedAccuracy,pageSize,validateOptions,type Snapshot} from "./batch";
import type {PublicPlayer} from "./search";

const titles={
  running:"Analyzing",pausing:"Pausing after this game",paused:"Paused",
  failed:"Interrupted",complete:"Analysis complete",cancelled:"Stopped",
};
type Player=Pick<PublicPlayer,"platform"|"username">;
const units=(n:number,unit:string)=>n.toLocaleString()+" "+unit+(n===1?"":"s");
const cacheKey="chessmind.lastEngineReview";
const ids=new Map<string,string>();

export function lastEnginePlayer():Player|undefined {
  try {
    const saved=JSON.parse(sessionStorage.getItem(cacheKey)??"null");
    if (saved && ["chess_com","lichess"].includes(saved.platform) && typeof saved.username==="string") return saved;
  } catch { return; }
}
export function selectReview(player:Player,id:string){
  const {platform,username}=player;
  const key="chessmind.engine."+platform+"."+username.toLowerCase();
  ids.set(key,id);
  try {
    sessionStorage.setItem(key,id);
    sessionStorage.setItem(cacheKey,JSON.stringify({platform,username}));
  } catch { /* The in-memory handle still works. */ }
}

function stored(key:string) {
  try { return ids.get(key)??sessionStorage.getItem(key); } catch { return ids.get(key); }
}

export function BulkPanel({platform,username}:Player) {
  const key="chessmind.engine."+platform+"."+username.toLowerCase();
  const [amount,setAmount]=useState(String(DEFAULT_COUNT));
  const [all,setAll]=useState(false);
  const [from,setFrom]=useState("");
  const [to,setTo]=useState("");
  const [job,setJob]=useState<Snapshot>();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const [lost,setLost]=useState(false);
  const request=useRef(0);
  const options={count:all?null:Number(amount),from,to};
  const running=job?.state==="running" || job?.state==="pausing";
  const locked=running || job?.state==="paused" || job?.state==="failed";

  const update=useCallback(async (id:string,action:"status"|"pause"|"stop"|"resume",page:number)=>{
    const seq=++request.current;
    if(action!=="status") setPending(true);
    try {
      const data=await controlBatch(id,action,page);
      if(seq!==request.current) return;
      if (!("id" in data)) {
        setError(data.error);
        if (action==="status") {
          ids.delete(key);
          setJob(undefined);
          setLost(false);
          try {
            sessionStorage.removeItem(key);
            const last=lastEnginePlayer();
            if (last?.platform===platform && last.username===username) sessionStorage.removeItem(cacheKey);
          } catch { /* Memory only. */ }
        }
        return;
      }
      setJob(data);
      setError("");
      setLost(false);
    } catch {
      if (seq===request.current) {
        setError("Connection interrupted. Reconnect to check progress.");
        setLost(true);
      }
    } finally {
      if(seq===request.current) setPending(false);
    }
  },[key,platform,username]);

  useEffect(()=>{
    const counter=request;
    const id=stored(key);
    if (id) {
      setPending(true);
      void update(id,"status",0);
    }
    return ()=>{counter.current++;};
  },[key,update]);

  useEffect(()=>{
    if (!job || !running || pending || lost) return;
    const timer=setTimeout(()=>void update(job.id,"status",job.page),1800);
    return ()=>clearTimeout(timer);
  },[job,running,pending,lost,update]);

  async function submit(event:FormEvent) {
    event.preventDefault();
    if (pending || locked || !validateOptions(options)) return;
    setPending(true);
    setError("");
    try {
      const data=await startBatch(platform,username,options);
      if (!("id" in data)) {setError(data.error);return;}
      selectReview({platform,username},data.id);
      setLost(false);
      setJob(data);
    } catch {setError("Could not start analysis. Please try again.");}
    finally {setPending(false);}
  }
  const target=job?.options.count;
  const finished=job?.state==="complete";
  const base=platform==="lichess"?"https://lichess.org/":"https://www.chess.com/game/";
  return <section className="pi-bulk" aria-label="Stockfish game analysis">
    <div className="pi-row"><h2 className="pi-actions"><Cpu size={21}/> Stockfish analysis</h2>
      <em className="pi-cap">Latest games first</em></div>
    {!locked && <form onSubmit={submit}>
      <p>Review {username}’s moves in completed standard games. Enter any count or choose a preset. You can use other pages while the server works.</p>
      <div className="pi-actions">
        <label>Games to analyze
          <input type="number" min="1" step="1" required disabled={all || pending} value={all?"":amount}
            placeholder="All" onChange={e=>setAmount(e.target.value)}/>
        </label>
        {[10,25,50,100].map(n=><button type="button" key={n} disabled={pending}
          aria-pressed={!all && Number(amount)===n} onClick={()=>{setAll(false);setAmount(String(n));}}>{n}</button>)}
        <button type="button" disabled={pending} aria-pressed={all} onClick={()=>setAll(!all)}>All games</button>
      </div>
      <details><summary>Filter by date{from || to ? " · active" : ""}</summary>
        <div className="pi-actions">
          <label>From<input type="date" value={from} max={to} onChange={e=>setFrom(e.target.value)}/></label>
          <label>Through<input type="date" value={to} min={from} onChange={e=>setTo(e.target.value)}/></label>
          <button type="button" onClick={()=>{setFrom("");setTo("");}}>Clear dates</button>
        </div>
      </details>
      <div className="pi-actions">
        <button className="pi-primary" type="submit" disabled={pending || lost || !validateOptions(options)}>
          {pending?"Checking…":all?"Analyze all games":"Analyze "+amount+(amount==="1"?" game":" games")}
        </button>
        <small>{all || Number(amount)>100?"A large review can take hours. ":""}One game at a time · Keep the local server running.</small>
      </div>
    </form>}
    {error && <p role="alert">{error}</p>}
    {pending && !running && <ChessLoader label="Checking review…"/>}
      {lost && <button type="button" onClick={()=>void update(stored(key)!,"status",0)}>Reconnect</button>}
    {job && <div className="pi-run">
      <div className="pi-row">
        <div role="status"><b>{titles[job.state]} · {job.completed.toLocaleString()}{target?" / "+target.toLocaleString():""} {(target??job.completed)===1?"game":"games"}</b>
          <small>{job.current}{job.options.from || job.options.to ? " · "+(job.options.from||"Start")+" to "+(job.options.to||"today"):""}</small>
        </div>
        <div className="pi-actions">
          {job.state==="complete" && !!job.completed && <Link className="pi-link" href={"/train?review="+job.id}>Train this review →</Link>}
          {finished && !!job.completed && <a className="pi-link" href="#review-progress">View progress ↓</a>}
          {job.state==="running" && <button disabled={pending} onClick={()=>void update(job.id,"pause",job.page)}>Pause analysis</button>}
          {(job.state==="paused" || job.state==="failed") && <button disabled={pending} onClick={()=>void update(job.id,"resume",job.page)}>
            {job.state==="failed"?"Retry analysis":"Resume analysis"}</button>}
          {locked && <button disabled={pending} onClick={()=>void update(job.id,"stop",job.page)}>Stop</button>}
        </div>
      </div>
      {running && <small>Continue browsing and reopen the review from Player Insights in this tab. Pause takes effect after the current game.</small>}
      {running && !lost && <ChessLoader label="Stockfish review" completed={job.completed} total={target}/>}
      {running && <progress aria-label="Games analyzed" value={target?job.completed:undefined} max={target??1}/>}
      {job.error && <p role="alert">{job.error}</p>}
      {finished && !job.completed && <p>No playable standard games found. Try a wider date range.</p>}
      {finished && !!target && job.completed>0 && job.completed<target && <p>Found {units(job.completed,"eligible game")} in this range.</p>}
      {job.skipped>0 && <small>{units(job.skipped,"ineligible record")} skipped while reading the archive.</small>}
      {job.completed>0 && <>
        <div className="pi-stats">{[["Est. accuracy",estimatedAccuracy(job.totals)],["Inaccuracies",job.totals.inaccuracies],
          ["Mistakes",job.totals.mistakes],["Blunders",job.totals.blunders]].map(([name,value])=>
          <section key={name}><small>{name}</small><strong>{value}</strong></section>)}</div>
        <small>{job.results[0]?.engine} · {units(job.totals.moves,"move")} reviewed · {units(job.totals.missed,"missed mate")}.
          Accuracy is estimated from average win-chance loss. Timed searches target depth 16, up to 20 for critical moves.</small>
        {finished && <OpeningPanel key={"openings-"+job.id} id={job.id} base={base}/>}
        {finished && <ReviewCoach provider={job.provider} key={"coach-"+job.id} id={job.id} username={username} base={base} count={job.completed}/>}
        {finished && <PersonalTraining key={"puzzles-"+job.id} id={job.id} username={username}/>}
        {job.profile && <StyleReport profile={job.profile} base={base}/>}
        {job.state==="complete" && job.profile && <ProgressPanel provider={job.provider} key={job.id} id={job.id} profile={job.profile} base={base}/>}
        <h3>Game reviews</h3>
        {job.results.map(({game,moments,...row})=><details key={game.id}>
          <summary>vs {game.opponent} · {estimatedAccuracy(row)} accuracy
            <small>{new Date(game.time).toISOString().slice(0,10)} · {game.color} · {game.format} · {game.result} · {units(row.blunders,"blunder")} · {units(row.mistakes,"mistake")}</small>
          </summary>
          {moments.map(m=><div key={m.number} className="pi-turn">
            <b>Move {m.number} · {m.played} · {m.missed?"missed mate":m.label}</b>
            <p>{m.best===m.played?"Stockfish agrees.":"Stockfish prefers "+m.best+"."} Win chance lost {m.loss.toFixed(1)} points.</p>
            <small>Depth {m.depth} · {m.line}</small>
          </div>)}
          <a className="pi-link" href={base+game.id} target="_blank" rel="noopener noreferrer">Open original game ↗</a>
        </details>)}
        {job.completed>pageSize && <div className="pi-actions">
          <button disabled={!job.page || pending} onClick={()=>void update(job.id,"status",job.page-1)}>Newer reviews</button>
          <small>Page {job.page+1} of {Math.ceil(job.completed/pageSize)}</small>
          <button disabled={(job.page+1)*pageSize>=job.completed || pending} onClick={()=>void update(job.id,"status",job.page+1)}>Older reviews</button>
        </div>}
      </>}
    </div>}
  </section>;
}
