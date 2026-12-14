import {useState} from "react";
import {CalendarDays} from "lucide-react";
import {coachPlan} from "./bulkActions";
import {topics} from "./StyleReport";
import type {Profile} from "./profile";

type Days=import("./progress").PracticeDay[];
const drills={
  compare:"Write down two options. Which would you choose, and why?",
  recall:"Cover your notes and try again from memory. What did you miss the first time?",
  reflect:"Write one short reminder you can use before your next decision.",
  apply:"Play one slow game. Afterwards, find one moment when you used this habit.",
};
const week=["compare","reflect","compare","recall","apply","recall","apply"] as const;


function saved(key:string,profile:Profile):{checked:number[];ai:Days|null} {
  try {
    const value=JSON.parse(sessionStorage.getItem(key)??"null");
    if(Array.isArray(value?.checked) && value.checked.every((i:number)=>Number.isInteger(i) && i>=0 && i<7)
      && (!value.ai || (Array.isArray(value.ai) && value.ai.length===7 && value.ai.every((d:Days[number])=>
        Object.hasOwn(drills,d.exercise) && profile.focus.some(p=>p.area===d.area))))) return value;
  } catch { /* Storage is optional in private browsing. */ }
  return {checked:[],ai:null};
}

export function PracticePlan({provider,id,profile,base,initial,schedule,onDay}:{provider?:string;id:string;profile:Profile;base:string;
  initial?:number[];schedule?:Days;onDay?:(index:number,checked:boolean)=>Promise<boolean>}) {
  const key="insights-week:"+id;
  const [{checked,ai},setProgress]=useState(()=>{
    const value=saved(key,profile);
    return {ai:schedule??value.ai,checked:initial??value.checked};
  });
  const [pending,setPending]=useState(false);
  const [notice,setNotice]=useState("");
  const priorities=profile.focus.slice(0,3);
  if (!profile.games) return null;
  if (!priorities.length) return <section><h3>Your practice week</h3>
    <p>There’s no recurring issue to build a plan around yet. Review more games or revisit a close decision below.</p>
  </section>;
  const days:Days=ai??week.map((exercise,i)=>({exercise,area:priorities[i%priorities.length].area}));
  const first=priorities[0];
  function save(checked:number[],ai:Days|null) {
    setProgress({checked,ai});
    try {sessionStorage.setItem(key,JSON.stringify({checked,ai}));}
    catch {if(!onDay) setNotice("Progress is available until you leave this page.");}
  }
  async function toggle(index:number,value:boolean){
    const updated=value?[...checked,index]:checked.filter(k=>k!==index);
    if(onDay){
      setPending(true);
      const ok=await onDay(index,value);
      setPending(false);
      if(!ok) return;
    }
    save(updated,ai);
  }
  async function personalize() {
    setPending(true);
    setNotice("");
    try {
      const result=await coachPlan(id);
      if (!result) throw new Error();
      if("error" in result){setNotice(result.error+" Your Stockfish-based plan is still ready.");return;}
      save([],result);
    } catch {setNotice("AI unavailable. Your Stockfish-based plan is still ready.");}
    finally {setPending(false);}
  }
  return <section className="pi-week">
    <div className="pi-row"><em className="pi-cap"><CalendarDays size={16}/> Your practice week</em>
      <b>{checked.length} of 7 complete</b></div>
    <h3>{topics[first.area][0]}</h3>
    <p>Start here because this pattern appeared in {first.affected} of {first.eligible} relevant games.
      Spend about ten minutes on review days. Allow extra time for practice games.</p>
    <progress value={checked.length} max={7} aria-label="Practice days completed"/>
    {!checked.length && !ai && <div className="pi-actions">
      <button type="button" disabled={pending || !provider} onClick={()=>void personalize()}>
        {pending?"Planning…":"Personalize with AI"}</button>
      <small>{provider?"Optional · Sends only style and summary statistics to "+provider+". Choose before starting.":"Local plan · No AI provider configured."}</small>
    </div>}
    {notice && <p role="status">{notice}</p>}
    <small>{ai?"AI schedule":"Stockfish-based schedule"} · {onDay?"Completed days are saved with this review.":"Progress stays in this tab."}</small>
    {days.map(({area,exercise},i)=>{
      const issue=priorities.find(p=>p.area===area)!;
      const n=days.slice(0,i).filter(day=>day.area===area).length;
      const ex=issue.examples[n%issue.examples.length];
      const move=ex?.move;
      return <div className="pi-day" key={i+"-"+area+"-"+exercise}>
        <input type="checkbox" disabled={pending} aria-label={"Complete day "+(i+1)} checked={checked.includes(i)}
          onChange={e=>void toggle(i,e.target.checked)}/>
        <details open={i===0}>
          <summary>Day {i+1} · {topics[area][0]}</summary>
          <p>{area==="clock"?"Check how much time was left after moves 10 and 20.":topics[area][1]}</p>
          <p>{drills[exercise]}</p>
          {ex && <a className="pi-link" href={base+ex.id} target="_blank" rel="noopener noreferrer">
            {move?"Move "+move.number+" · ":""}{ex.side} vs {ex.opponent} ↗</a>}
          {move && <details><summary>Compare with Stockfish</summary>
            <p>You played {move.played}. Stockfish preferred {move.best}.</p>
            <small>{move.line}</small>
          </details>}
        </details>
      </div>;
    })}
    {checked.length===7 && <p>Week complete. Review your next games and compare how often this pattern returns.</p>}
  </section>;
}
