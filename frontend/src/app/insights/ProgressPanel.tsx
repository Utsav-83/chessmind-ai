"use client";

import {ChessLoader} from "../../components/ChessLoader";
import {useEffect,useState} from "react";
import {TrendingUp} from "lucide-react";
import {changeGoal,progressReport,setPractice} from "./bulkActions";
import {areas,dateLabel,metrics,trainingStats,type Report} from "./progress";
import {estimatedAccuracy} from "./batch";
import {PracticePlan} from "./PracticePlan";
import type {Profile} from "./profile";
import {topics} from "./topics";

function Trend({title,values,suffix=""}:{title:string;values:{time:number;y:number}[];suffix?:string}){
  const last=values.at(-1);
  if(!last) return <section><b>{title}</b><p>No rated games with a recorded rating.</p></section>;
  const low=values.reduce((m,v)=>Math.min(m,v.y),Infinity);
  const high=values.reduce((m,v)=>Math.max(m,v.y),-Infinity);
  const delta=Number((last.y-values[0].y).toFixed(1));
  const stride=Math.ceil(values.length/250);
  const visible=values.filter((_,i)=>i%stride===0 || i===values.length-1);
  const path=visible.map(({y},i)=>[visible.length===1?160:6+i*308/(visible.length-1),
    high===low?45:80-70*(y-low)/(high-low)]);
  return <section>
    <small>{title}</small>
    <div className="pi-row"><strong>{last.y}{suffix}</strong>
      <small>{values.length>1?(delta>0?"+":"")+delta+(suffix?" pp":"")+" since first game":"Single game"}</small></div>
    <svg role="img" aria-label={title+" from "+values[0].y+" to "+last.y} viewBox="0 0 320 90">
      {[10,45,80].map(y=><path key={y} d={"M6 "+y+"H314"} stroke="var(--border)" strokeDasharray="4 5"/>)}
      <polyline points={path.map(p=>p.join(",")).join(" ")} stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinejoin="round"/>
      {path.map(([x,y],i)=> <circle key={i} cx={x} cy={y} r={i===path.length-1?4:values.length>90?1:2.5} fill="currentColor">
        <title>{dateLabel(visible[i].time)} · {visible[i].y}{suffix}</title></circle>)}
    </svg>
    {stride>1 && <small>Chart sampled every {stride} games plus the latest.</small>}
    <div className="pi-row"><small>{dateLabel(values[0].time)}</small><small>{dateLabel(last.time)}</small></div>
  </section>;
}

type Props={provider?:string;id:string;profile?:Profile;base?:string};
export function ProgressPanel({provider,id,profile,base}:Props) {
  const [data,setData]=useState<Report>();
  const [format,setFormat]=useState("");
  const [error,setError]=useState("");
  const [retry,setRetry]=useState(0);
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let live=true;
    progressReport(id).then(report=>{
      if(!live) return;
      if(!report) throw new Error();
      setData(report);
      setError("");
    }).catch(()=>{if(live) setError("Unable to load saved progress.");});
    return ()=>{live=false;};
  },[id,retry]);
  useEffect(()=>{
    if(data && window.location.hash==="#review-progress"){
      document.getElementById("review-progress")?.scrollIntoView({block:"start"});
      window.history.replaceState(null,"",window.location.pathname+window.location.search);
    }
  },[data]);
  const alert=error && <div className="pi-actions" role="alert">{error}<button onClick={()=>setRetry(n=>n+1)}>Reload progress</button></div>;
  if(!data) return <>{alert||<ChessLoader label="Loading progress…"/>}
    {error && profile && <PracticePlan provider={provider} id={id} profile={profile} base={base??""}/>}</>;
  const {games,training,reviews}=data;
  const formats=[...new Set(games.map(g=>g.format))];
  const selected=format||formats[0];
  const m=metrics(games,selected);
  const {recent,before,size}=m;
  const stats=trainingStats(training);
  const checks=Object.keys(training.days).filter(k=>k.startsWith(id+":")).map(k=>Number(k.split(":")[1]));
  async function saveGoal(goal:number){
    setBusy(true);
    try {
      if(!await changeGoal(id,goal)) throw new Error();
      setData(old=>old && {...old,training:{...old.training,goal}});
      setError("");
    } catch {setError("Goal could not be saved.");}
    finally {setBusy(false);}
  }
  async function checkDay(index:number,checked:boolean){
    try {
      if(!await setPractice(id,index,checked)) throw new Error();
      setRetry(n=>n+1);
      return true;
    } catch {setError("Practice change could not be saved.");return false;}
  }
  return <>
    <section id="review-progress" className="pi-progress" aria-label="Progress and improvement">
      <div className="pi-row">
        <h3><TrendingUp size={19}/> Your progress</h3>
        <select aria-label="Progress time control" value={selected} onChange={e=>setFormat(e.target.value)}>
          {formats.map(f=><option key={f}>{f}</option>)}
        </select>
      </div>
      <p>{m.games.length} {selected} {m.games.length===1?"game":"games"} · {games.length} unique across {reviews.length} saved {reviews.length===1?"review":"reviews"}. Overlapping games count once.</p>
      <div className="pi-two">
        <Trend title="Recorded rating" values={m.games.flatMap(g=>g.rating===null?[]:[{time:g.time,y:g.rating}])}/>
        <Trend title="Estimated accuracy per game" suffix="%" values={m.games.map(g=>({time:g.time,y:parseFloat(estimatedAccuracy(g))}))}/>
      </div>
      <small>Oldest to newest by game date. Ratings use rated games only. Accuracy uses estimated win-chance loss.</small>
      {recent && before ? <>
        <h4>Latest {size} vs previous {size}</h4>
        <p>Accuracy {before.accuracy}% → {recent.accuracy}% · Blunders {before.blunders} → {recent.blunders}</p>
        <small>Errors per 100 relevant moves. Lower is better. A dash means no matching positions.</small>
        {areas.map(area=>{
          const a=before.areas[area],b=recent.areas[area];
          return <div className="pi-line" key={area}><span>{topics[area][0]}</span>
            <span>{a??"—"} → {b??"—"} <small>{a===null || b===null?"No comparison":b<a?"Fewer errors":b>a?"More errors":"Unchanged"}</small></span></div>;
        })}
      </>:<p>Review at least one more game in this time control to compare performance.</p>}
      <details><summary>Weekly reports · Monday to Sunday (UTC)</summary>
        {m.weeks.map(w=><div className="pi-line" key={w.start}><span>Week of {dateLabel(w.start)}
          <small>{w.wins} W · {w.draws} D · {w.losses} L</small></span>
          <span>{w.accuracy}% accuracy<small>{w.blunders} blunders</small></span></div>)}
      </details>
      <h4>Training across all time controls</h4>
      <div className="pi-row"><b>{stats.weekDays} of {training.goal} days this week · {stats.streak}-day streak</b>
        <label>Weekly goal <select aria-label="Weekly training goal" value={training.goal} disabled={busy} onChange={e=>void saveGoal(Number(e.target.value))}>
          {[1,2,3,4,5,6,7].map(n=><option key={n} value={n}>{n} {n===1?"day":"days"}</option>)}
        </select></label>
      </div>
      <progress aria-label="Weekly goal progress" max={training.goal} value={Math.min(stats.weekDays,training.goal)}/>
      <small>{stats.weekDays>=training.goal?"Goal reached! ":""}Complete a practice day or finish a personal puzzle. Each UTC date counts once.</small>
      {alert}
      <details><summary>Training history · {Object.keys(training.days).length} completed activities · {training.attempts.length} puzzle attempts</summary>
        {training.attempts.length>0 && <p>{stats.solved} solved independently · {Math.round(100*stats.solved/training.attempts.length)}% unassisted</p>}
        {stats.themes.map(([theme,t])=><div className="pi-line" key={theme}><span>{theme.replaceAll("_"," ")}</span><span>{t.wins} of {t.attempts} unassisted<small>{t.lastWeek} last week → {t.thisWeek} this week</small></span></div>)}
        {[...training.attempts].reverse().map((a,i)=><p key={i}>{dateLabel(a.at)} · vs {a.opponent}, move {a.number} · {a.won?"Solved independently":"Assisted or revealed"}</p>)}
        {Object.entries(training.days).sort((a,b)=>b[1]-a[1]).map(([key,at])=><p key={key}>{dateLabel(at)} · Practice day {Number(key.split(":")[1])+1} completed</p>)}
        {!training.attempts.length && !Object.keys(training.days).length && <p>No practice recorded yet. Start with a puzzle or the practice plan below.</p>}
      </details>
    </section>
    {profile && <PracticePlan provider={provider} key={id} id={id} profile={profile} base={base??""} initial={checks} schedule={training.plans?.[id]} onDay={checkDay}/>}
  </>;
}
