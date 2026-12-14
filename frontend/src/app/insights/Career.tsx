import {ChessLoader} from "../../components/ChessLoader";
import { useEffect, useRef, useState } from "react";
import { advice, group, record, type Game } from "./historyData";
import { historyPage, type PublicPlayer } from "./search";

type Snapshot = {player:PublicPlayer; games:Game[]; excluded:number; saved:number};
const recent = new Map<string,Snapshot>();
const keyFor = (player:PublicPlayer)=>player.platform+":"+player.username.toLowerCase();
const storageKey = "chessmind.publicReports.v1";

export function recentReports() {
  if (typeof window === "undefined") return [];
  if (!recent.size) {
    try {
      const reports:Snapshot[]=JSON.parse(sessionStorage.getItem(storageKey) || "[]");
      for (const item of reports.slice(-2)) {
        if (Array.isArray(item.games) && item.player?.username) recent.set(keyFor(item.player), item);
      }
    } catch {
      // The in-memory reports still work when tab storage is disabled.
      recent.clear();
    }
  }
  return Array.from(recent.values()).reverse();
}

function remember(item:Snapshot) {
  const key=keyFor(item.player);
  recent.delete(key);
  recent.set(key,item);
  if (recent.size>2) recent.delete(recent.keys().next().value!);
  try {
    sessionStorage.setItem(storageKey,JSON.stringify([...recent.values()]));
    return true;
  } catch {
    return false;
  }
}

function Coverage({player,games}:{player:PublicPlayer;games:Game[]}) {
  if (player.total===undefined || games.length===player.total) return null;
  const {wins,draws,losses}=record(games);
  const rated=games.filter(g=>g.rated).length;
  const differences:string[]=[];
  if (player.results) {
    for (const [name,delta] of [["win",wins-player.results.win],["draw",draws-player.results.draw],
      ["loss",losses-player.results.loss]] as const) {
      if (!delta) continue;
      const noun=Math.abs(delta)===1 ? name : name==="loss" ? "losses" : name+"s";
      differences.push(Math.abs(delta)+(delta>0?" additional ":" fewer ")+noun);
    }
  }
  return <div>
    <p>Public archive · {games.length.toLocaleString()} unique records ({rated.toLocaleString()} rated)</p>
    <p>Profile · {player.total.toLocaleString()} games{player.rated!==undefined && " ("+player.rated.toLocaleString()+" rated)"}</p>
    <small>{differences.length>0 && "The archive shows "+differences.join(", ")+" compared with the profile. "}
      History uses unique game IDs. The platform reports profile totals separately.</small>
  </div>;
}

export function Career({player,onSaved}:{player:PublicPlayer;onSaved?:()=>void}) {
  const [saved,setSaved]=useState<Snapshot>();
  const [memoryOnly,setMemoryOnly]=useState(false);
  useEffect(()=>{
    const item=recentReports().find(r=>keyFor(r.player)===keyFor(player));
    if (item) {
      setSaved(item);
      setCount(item.games.length);
      setStatus("ready");
    }
  },[player]);
  const queue=useRef([""]);
  const archive=useRef(new Map<string,Game>());
  const stopped=useRef(false);
  const skipped=useRef(0);
  const [count,setCount]=useState(0);
  const [status,setStatus]=useState("idle");
  const [error,setError]=useState("");
  const games=saved?.games ?? [];
  useEffect(()=>()=>{stopped.current=true;},[]);
  async function load() {
    if (status==="ready") {
      archive.current.clear();
      queue.current=[""];
      skipped.current=0;
      setCount(0);
    }
    stopped.current=false;
    setStatus("loading");
    setError("");
    try {
      while (queue.current.length) {
        const page=await historyPage(player.platform,player.username,queue.current[0]);
        if ("error" in page) {
          setError(page.error);
          setStatus("paused");
          return;
        }
        queue.current.shift();
        queue.current.push(...page.next);
        for (const game of page.games) archive.current.set(game.id,game);
        skipped.current+=page.skipped;
        setCount(archive.current.size);
        if (stopped.current && queue.current.length) {
          setStatus("paused");
          return;
        }
      }

      const item={player,games:[...archive.current.values()].sort((a,b)=>b.time-a.time),
        excluded:skipped.current,saved:Date.now()};
      setMemoryOnly(!remember(item));
      setSaved(item);
      onSaved?.();
      setStatus("ready");
    } catch {
      setError("Connection interrupted. Resume to try again.");
      setStatus("paused");
    }
  }
  return <div className="pi-stack">
    <section className="pi-practice">
      <div className="pi-row"><div><em className="pi-cap">Career report</em>
        <h2>{status==="idle"?"Explore your full history":count.toLocaleString()+" public games"}</h2></div>
        {status==="ready" && <div className="pi-actions"><button onClick={load}>Refresh history</button></div>}
        {status!=="ready" && <div className="pi-actions">
          {status==="loading" ? <button onClick={()=>{stopped.current=true;setStatus("pausing");}}>Pause</button>
            : <button className="pi-primary" disabled={status==="pausing"} onClick={load}>
              {status==="idle"?"Load career statistics":status==="pausing"?"Pausing…":"Resume"}</button>}
        </div>}
      </div>
      {(status==="loading" || status==="pausing") && <ChessLoader label="Reading game archives…"/>}
      <p role="status">{status==="idle"?"Read every public game for this account. Large archives can take several minutes. Games stay out of your library."
        :status==="ready"?"Archive checked. Standard games drive your report. Variants and forfeits before play are listed separately."
        :status==="paused"?"Download paused. Keep this page open to resume.":"Reading public games… Keep this page open."}</p>
      {error && <p role="alert">{error}</p>}
      {status==="ready" && saved && <>
        <small>Checked {new Date(saved.saved).toLocaleString()} · {memoryOnly?"Available until reload":"Saved in this tab"}</small>
        {saved.excluded>0 && <small>{saved.excluded} unfinished or unreadable records excluded.</small>}
        <Coverage player={player} games={games}/>
      </>}
    </section>
    {status==="ready" && games.length>0 && <Report games={games} lichess={player.platform==="lichess"}/>}
  </div>;
}

const date=(game:Game)=>new Date(game.time).toISOString().slice(0,10);
function Breakdown({title,rows}:{title:string; rows:[string,Game[]][]}) {
  return <section><h3>{title}</h3><small>Wins · Draws · Losses</small>
    {rows.map(([name,list])=>{
      const r=record(list);
      return <div className="pi-line" key={name}><span>{name}<small>{r.wins} W · {r.draws} D · {r.losses} L</small></span>
        <span>{r.rate}% wins<small>{list.length.toLocaleString()} played</small></span></div>;
    })}
  </section>;
}

function Ratings({games}:{games:Game[]}) {
  const rated=games.filter(g=>g.rated && g.rating);
  const points=rated.map(g=>g.rating!).reverse();
  if (points.length<2) return null;
  const low=points.reduce((a,b)=>Math.min(a,b)), high=points.reduce((a,b)=>Math.max(a,b));
  const coords=points.map((v,i)=>[i*600/(points.length-1),115-110*(v-low)/(high-low||1)].join(",")).join(" ");
  return <section className="pi-chart"><em className="pi-cap">{games[0].format} · Rating at game time</em>
    <div className="pi-row"><b>{points[0]} → {points.at(-1)}</b><span>Peak observed {high}</span></div>
    <svg viewBox="0 0 600 120" role="img" aria-label="Rating by rated game, oldest to newest">
      <polyline fill="none" stroke="currentColor" strokeWidth="2" points={coords}/>
    </svg>
    <div className="pi-row"><span>{date(rated[rated.length-1])}</span><span>{points.length} rated games</span><span>{date(rated[0])}</span></div>
  </section>;
}

function Report({games,lichess}:{games:Game[];lichess:boolean}) {
  const [format,setFormat]=useState("");
  const [color,setColor]=useState("");
  const [page,setPage]=useState(0);
  const standard=games.filter(g=>g.standard);
  const variants=games.filter(g=>!g.standard);
  const formats=group(standard,"format");
  const selected=standard.filter(g=>(!format || g.format===format) && (!color || g.color===color));
  const stats=record(selected);
  const shown=selected.length ? group(selected,"format")[0][1] : [];
  const archive=format || color ? selected : games;
  const months=new Map<string,Game[]>();
  for (const game of selected) {
    const month=date(game).slice(0,7);
    if (!months.has(month)) months.set(month,[]);
    months.get(month)!.push(game);
  }
  const base=lichess?"https://lichess.org/":"https://www.chess.com/game/";
  return <>
    {standard.length>0 && <>
      <div className="pi-row"><div><h2>Standard chess</h2><small>{selected.length>0 && (date(selected[selected.length-1])===date(selected[0])
        ? date(selected[0]) : date(selected[selected.length-1])+" to "+date(selected[0]))}
        {selected.length>0 && " · Rated and casual"}</small></div>
        <div className="pi-actions">
          <select aria-label="Career format" value={format} onChange={e=>{setFormat(e.target.value);setPage(0);}}>
            <option value="">All formats in these games</option>{formats.map(([f])=><option key={f}>{f}</option>)}
          </select>
          <select aria-label="Career color" value={color} onChange={e=>{setColor(e.target.value);setPage(0);}}>
            <option value="">Both colors</option><option>White</option><option>Black</option>
          </select>
        </div>
      </div>
      {selected.length ? <>
        <div className="pi-stats">{[["Games",selected.length.toLocaleString()],["Wins",stats.wins+" ("+stats.rate+"%)"],["Draws",stats.draws],["Losses",stats.losses]].map(([k,v])=>
          <section key={k}><small>{k}</small><strong>{v}</strong></section>)}</div>
        <div className="pi-two">
          <section className="pi-practice pi-advice"><em className="pi-cap">Your next steps</em>
            {advice(selected).map(t=><p key={t}>{t}</p>)}
            <small>Based on game results. Score counts each draw as half a win. Filter by format to tailor these suggestions.</small>
          </section>
          <Ratings games={shown}/>
          <Breakdown title="Time controls" rows={group(selected,"format")}/>
          <Breakdown title="Playing as White and Black" rows={group(selected,"color")}/>
          <Breakdown title="Most played openings" rows={group(selected,"opening").slice(0,6)}/>
          <Breakdown title="Recent activity · UTC" rows={[...months].slice(0,6)}/>
        </div>
      </> : <p>No games match these filters.</p>}
    </>}
    {!!variants.length && !format && !color && <Breakdown title="Other results" rows={group(variants,"variant")}/>}
    {!!archive.length && <section>
      <div className="pi-row"><h3>Game history · {archive.length.toLocaleString()}</h3>
        <div className="pi-actions"><button disabled={!page} onClick={()=>setPage(page-1)}>Newer</button>
          <button disabled={(page+1)*10>=archive.length} onClick={()=>setPage(page+1)}>Older</button></div></div>
      {archive.slice(page*10,page*10+10).map(g=><a key={g.id} className="pi-line" href={base+g.id} target="_blank" rel="noopener noreferrer">
        <span>vs {g.opponent} {g.other && "("+g.other+")"}<small>{date(g)} · {g.color} · {g.standard?g.opening:g.variant}</small></span>
        <span>{g.result}<small>{g.format}</small></span></a>)}
    </section>}
  </>;
}
