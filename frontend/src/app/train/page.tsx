"use client";
import React,{useEffect,useState} from "react";
import Link from "next/link";
import {ArrowRight,BookOpen,BrainCircuit,CalendarDays,ChevronRight,Flame,Puzzle,Timer,Target} from "lucide-react";
import {ChessLoader} from "../../components/ChessLoader";
import {ChessBoard} from "../../components/newui/board/ChessBoard";
import {useAuth} from "../../auth/context";
import {savedReviews,trainingSource,personalDeck,getRepertoire} from "../insights/bulkActions";
import type {Saved} from "../insights/progress";
import {topics} from "../insights/topics";
import {gameWeeks,adaptive,dayKey,difficulty,localKey,openingName,openingSet,readLocal,score,stats,streak,
  type Attempt,type Level,type Source} from "./training";
import {Session,type Drill} from "./Session";
import "./train.css";

const pct=(rows:Attempt[])=>rows.length?score(rows)+"%":"—";
const names={puzzles:"Daily puzzles",openings:"Opening recall",mistakes:"Critical decisions"};
export default function Train(){
  const {user}=useAuth();
  const [reviews,setReviews]=useState<Saved[]>();
  const [id,setId]=useState("");
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    let active=true;
    setError("");
    savedReviews().then(list=>{
      if(!active)return;
      const param=new URLSearchParams(location.search).get("review");
      setReviews(list);setId(list.find(r=>r.id===param)?.id??list[0]?.id??"");
    }).catch(()=>{if(active)setError("Could not load saved reviews.");});
    return ()=>{active=false;};
  },[retry]);
  const selected=reviews?.find(r=>r.id===id);
  return <div className="train">
    <header className="tr-row">
      <div><small>ChessMind · Practice</small><h1>Training room</h1></div>
      {selected && <select aria-label="Training review" value={id} onChange={e=>{
        const next=e.target.value;
        const url=new URL(location.href);
        url.searchParams.set("review",next);
        window.history.replaceState(null,"",url);
        setId(next);
      }}>
        {reviews?.map(r=><option key={r.id} value={r.id}>{r.username} · {r.platform==="lichess"?"Lichess":"Chess.com"} · {r.count} {r.count===1?"game":"games"} · {new Date(r.time).toLocaleString()}</option>)}
      </select>}
    </header>
    {error?<div role="alert">{error} <button onClick={()=>setRetry(n=>n+1)}>Retry</button></div>:
      !reviews?<ChessLoader label="Finding your games…"/>:!selected?
      <section className="tr-box"><BrainCircuit size={36}/><h2>Start with one of your games</h2>
        <p>Find your Chess.com or Lichess username in Player Insights. Complete a Stockfish review to unlock positions, opening lines and personal puzzles here.</p>
        <Link className="primary" href="/insights">Open Player Insights <ArrowRight size={16}/></Link></section>:
      <Room key={selected.id} review={selected} storage={localKey(user!.id,selected.platform,selected.username)}/>}
  </div>;
}

function Room({review,storage}:{review:Saved;storage:string}){
  const [data,setData]=useState<Source>();
  const [{rows,level},setState]=useState(()=>readLocal(storage));
  const [warning,setWarning]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState("");
  const [tasks,setTasks]=useState<Drill[]>([]);
  const [now,setNow]=useState(()=>Date.now());
  const [count,setCount]=useState(3);
  const [color,setColor]=useState("White");
  const [format,setFormat]=useState("");
  const [opening,setOpening]=useState("");
  const [reload,setReload]=useState(0);
  useEffect(()=>{
    let active=true;
    setError("");
    trainingSource(review.id).then(source=>{
      if(!active)return;
      if(!source){setError("Review unavailable. Reopen Player Insights.");return;}
      setData(source);
      if(!source.openings.some(r=>r.game.color==="White"))setColor("Black");
    }).catch(()=>{if(active)setError("Could not open this review.");});
    const timer=setInterval(()=>setNow(Date.now()),30000);
    return ()=>{active=false;clearInterval(timer);};
  },[review.id,reload]);
  function save(next:Attempt[],mode:Level){
    const value={rows:next.slice(-2000),level:mode};
    setState(value);setNow(Date.now());
    try{localStorage.setItem(storage,JSON.stringify(value));}
    catch{setWarning("Browser storage is unavailable. Progress lasts until you leave.");}
  }
  if(!data)return error?<div role="alert">{error} <button onClick={()=>setReload(n=>n+1)}>Retry</button></div>:<ChessLoader label="Preparing your positions…"/>;
  if(tasks.length)return <>{warning && <p role="alert">{warning}</p>}
    <Session id={review.id} level={level} provider={data.provider} tasks={tasks} save={a=>save([...rows,a],level)}
      exit={()=>{setTasks([]);setNow(Date.now());}}/></>;
  const {candidates,openings,deck,profile}=data;
  const last=new Map(rows.filter(a=>a.mode==="mistakes").map(a=>[a.key,a]));
  const mistakes=[...candidates].sort((a,b)=>(last.get(a.key)?.won?1:0)-(last.get(b.key)?.won?1:0)||
    (last.get(a.key)?.at??0)-(last.get(b.key)?.at??0));
  const ready=adaptive(deck.puzzles,rows,now);
  const puzzles=rows.filter(a=>a.mode==="puzzles");
  const byColor=openings.filter(r=>r.game.color===color && r.moves.length>(color==="White"?0:1));
  const options=[...new Set(byColor.map(openingName))];
  const selected=options.includes(opening)?opening:options[0];
  const recall=rows.filter(a=>a.mode==="openings" && byColor.some(r=>r.game.id===a.key && openingName(r)===selected));
  const lines=openingSet(byColor,color,selected,recall.length);
  const today=rows.filter(a=>dayKey(a.at)===dayKey(now));
  const focus=profile.focus[0];
  const puzzleStats=stats(puzzles,now);
  const first=mistakes[0];
  const formats=[...new Set(data.games.map(g=>g.format))];
  const weeks=gameWeeks(data.games,format||formats[0]);
  const deviation=recall.filter(a=>a.deviation).at(-1)?.deviation;
  const week=Array.from({length:7},(_,i)=>{const d=new Date(now);d.setDate(d.getDate()-6+i);return d;});
  const weekly=rows.filter(a=>dayKey(a.at)>=dayKey(+week[0]));
  async function more(kind:"puzzles"|"openings"){
    if(!data||busy)return;
    setError("");
    try{
      if(kind==="openings"){
        setBusy("Recovering recorded openings…");
        const report=await getRepertoire(review.id,true);
        if(report.error)throw Error(report.error);
        setData({...data,openings:report.rows.filter(r=>r.moves.length)});
        if(report.missing)setError("Some games are still missing opening moves. Restore more from Player Insights.");
      }else{
        let next=data.deck;
        const limit=Math.min(next.total,next.checked+6);
        while(next.checked<limit && next.puzzles.length<deck.puzzles.length+3){
          setBusy("Checking position "+(next.checked+1)+" of "+limit+"…");
          const checked=await personalDeck(review.id,true);
          if(checked.error||checked.checked<=next.checked)throw Error(checked.error||"Could not verify this position.");
          next=checked;
          setData({...data,deck:next});
        }
        if(next.puzzles.length===deck.puzzles.length)setError("No verified puzzles in this group. You can still play the original decisions.");
      }
    }catch(e){setError(e instanceof Error?e.message:"Please try again.");}
    finally{setBusy("");}
  }
  return <>
    <div className="tr-row tr-options">
      <span>Progress and preferences stay in this browser.</span>
      <div className="tr-actions"><label>Positions <select value={count} onChange={e=>setCount(Number(e.target.value))}>{[1,3,5,10].map(n=><option key={n}>{n}</option>)}</select></label>
      <label>Coach <select value={level} onChange={e=>save(rows,e.target.value as Level)}>{["Beginner","Intermediate","Advanced"].map(x=><option key={x}>{x}</option>)}</select></label></div>
    </div>
    {warning && <p role="alert">{warning}</p>}
    <div className="tr-home">
      <section className="tr-box tr-hero">
        <div>
          <small><Target size={16}/> Today’s focus</small>
          <h2>{first?"Replay a critical decision":"Review your openings"}</h2>
          <p>{first?first.color+" to move · Move "+first.number+" vs "+first.opponent:"No saved mistakes for this review. Try opening recall or analyze more games."}</p>
          <p>{first?"Find a stronger move, then play on against Stockfish.":"Choose a line below to get started."}</p>
          {first?<button className="primary" disabled={!!busy} onClick={()=>setTasks(mistakes.slice(0,count).map(item=>({mode:"mistakes",item})))}>
            Start training <ArrowRight size={17}/></button>:<Link href="/insights">Player Insights →</Link>}
          {first && <p>{Math.min(count,mistakes.length)} of {mistakes.length} positions · Three hints each</p>}
        </div>
        {first && <div className="tr-preview" inert><ChessBoard fen={first.fen} orientation={first.color==="Black"?"black":"white"} coordinates={false} viewOnly/></div>}
      </section>
      <section className="tr-box">
        <small><CalendarDays size={16}/> Today’s practice</small>
        <h2>{today.length} completed</h2>
        {(["mistakes","openings","puzzles"] as const).map((mode,i)=>{
          const n=today.filter(a=>a.mode===mode).length;
          const goal=Math.min([3,1,5][i],[mistakes.length,openings.length,n+ready.length][i]);
          return <div key={mode}><div className="tr-row"><b>{names[mode]}</b><span>{goal?n+" / "+Math.max(n,goal):"—"}</span></div>
            <progress aria-label={names[mode]} value={n} max={Math.max(1,n,goal)}/></div>;
        })}
      </section>
    </div>
    <div className="tr-pair">
      <section className="tr-box">
        <small><BookOpen size={16}/> Opening trainer</small>
        <h2>Recall your repertoire</h2>
        <div className="tr-actions">{["White","Black"].map(c=><button key={c} aria-pressed={c===color} onClick={()=>{setColor(c);setOpening("");}}>{c}</button>)}</div>
        {selected?<><select aria-label="Opening" value={selected} onChange={e=>setOpening(e.target.value)}>
          {options.map(x=><option key={x}>{x}</option>)}</select>
          <p>{lines.length} recorded {lines.length===1?"line":"lines"} · Recall {pct(recall)} across {recall.length} attempts</p>
          {deviation && <p>Last deviation · {deviation}</p>}
          <button disabled={!!busy} onClick={()=>setTasks(lines.slice(0,count).map(item=>({mode:"openings",item})))}>Practise opening <ChevronRight size={16}/></button></>:
          <p>No playable lines for this side.</p>}
        {openings.length<review.count && <button disabled={!!busy} onClick={()=>void more("openings")}>Restore opening moves</button>}
      </section>
      <section className="tr-box">
        <small><Puzzle size={16}/> Adaptive puzzles</small>
        <h2>{ready.length} ready · {difficulty(rows)} target</h2>
        <p>{puzzleStats.weak?"Review "+puzzleStats.weak+" again. ":""}Failed puzzles return after 10 minutes. Independent solves return after 1, 3, 7 and 14 days.</p>
        <p>{pct(puzzles)} solved independently · {puzzles.length?puzzleStats.seconds+"s average":"No attempts yet"}</p>
        <div className="tr-actions">
          {!!ready.length && <button disabled={!!busy} onClick={()=>setTasks(ready.slice(0,count).map(item=>({mode:"puzzles",item})))}>Solve daily set <ChevronRight size={16}/></button>}
          {deck.checked<deck.total && <button disabled={!!busy} onClick={()=>void more("puzzles")}>Verify more positions</button>}
        </div>
        {!ready.length && <p>{deck.puzzles.length?"You’re caught up.":"No verified puzzles yet."} {deck.checked} of {deck.total} positions checked.</p>}
      </section>
    </div>
    {busy && <ChessLoader label={busy}/>}
    {error && <p role="alert">{error}</p>}
    <section className="tr-box">
      <div className="tr-row"><small><Flame size={16}/> Last seven days</small><b>{streak(rows,now)} day streak</b></div>
      <div className="tr-week">{week.map(d=>{
        const a=weekly.filter(r=>dayKey(r.at)===dayKey(+d));
        return <div key={+d} data-active={!!a.length}><span>{d.toLocaleDateString("en",{weekday:"short"})}</span><b>{a.length}</b></div>;
      })}</div>
      <div className="tr-row"><p>{weekly.length} activities · {pct(weekly)} independent</p><small><Timer size={15}/>{stats(weekly,now).seconds}s average</small></div>
    </section>
    <section className="tr-box">
      {formats.length>0 && <>
        <div className="tr-row"><h2>Recent game trends</h2>
        <select aria-label="Game format" value={format||formats[0]} onChange={e=>setFormat(e.target.value)}>
          {formats.map(f=><option key={f}>{f}</option>)}
        </select></div>
        <p>Latest active weeks in this review, starting Monday (UTC). Rates show errors per 100 relevant moves. A dash means no matching moves.</p>
        <div className="tr-pair">{weeks.map(w=><div key={w.start}>
          <strong>{new Date(w.start).toISOString().slice(0,10)} · {w.games} {w.games===1?"game":"games"}</strong>
          <p>{+(w.blunders/w.games).toFixed(2)} blunders per game · {w.clock} losses on time</p>
          <p>{w.endGames?w.endWins+" of "+w.endGames+" games reaching the endgame won":"No recorded endgames"}</p>
          <p>Opening {w.areas.opening??"—"} · Tactics {w.areas.tactics??"—"} · Endgame {w.areas.end??"—"}</p>
        </div>)}</div>
        {weeks.length===1 && <p>Review games from another week to compare.</p>}
      </>}
      <small><BrainCircuit size={16}/> From this review · {review.count} games</small>
      <h2>{focus?topics[focus.area][0]:"Game patterns"}</h2>
      {focus && <p>{topics[focus.area][1]} This appeared in {focus.affected} of {focus.eligible} relevant games.</p>}
      <div className="tr-row"><p>{profile.timeouts} losses on time · {profile.converted} of {profile.leads} leads converted</p>
        <Link href="/insights">See game trends →</Link></div>
    </section>
  </>;
}
