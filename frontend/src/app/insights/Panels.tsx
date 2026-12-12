import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ChevronRight, Crosshair, Trophy, Layers, Crown, Timer, Sparkles } from "lucide-react";
import { ChessBoard } from "../../components/newui/board/ChessBoard";
import { groups, byRating, wins, rate, type RecordGame as Game } from "./data";

export const tabs = ["Overview","Ratings","Openings","Weaknesses","Activity","Opponents","Training","Coach report"] as const;
export type Tab = typeof tabs[number];
type Games = {games:Game[]};
const date = (g:Game) => new Date(g.date+"T00:00:00Z").toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const loss = (g:Game) => g.review?.key?.loss ?? 0;
function Stats({games}:Games) {
  const white = games.filter(g=>g.color==="white").length;
  const lost = games.filter(g=>g.result==="loss").length;
  const drawn = games.length-wins(games)-lost;
  const lengths = games.map(g=>g.moves);
  const stats = [
    ["Games", games.length,white+" White · "+(games.length-white)+" Black",Layers],
    ["Win rate", rate(games)+"%",wins(games)+(wins(games)===1?" win · ":" wins · ")+lost+(lost===1?" loss":" losses")+(drawn?" · "+drawn+" drawn":""),Trophy],
    ["Wins by mate",games.filter(g=>g.mate && g.result==="win").length,"Of "+wins(games)+" victories",Crown],
    ["Avg. length", Math.round(lengths.reduce((a,b)=>a+b,0)/games.length)+" moves",Math.max(...lengths)+" longest",Timer],
  ] as const;
  return <div className="pi-stats">{stats.map(([name,value,desc,Icon])=><section key={name}>
    <div className="pi-row"><span>{name}</span><Icon size={19}/></div><strong>{value}</strong><small>{desc}</small>
  </section>)}</div>;
}

function RatingChart({games}:Games) {
  const values=games.map(g=>g.rating!);
  const min=Math.min(...values)-8, max=Math.max(...values)+8;
  const step=Math.max(1,Math.ceil(games.length/6));
  const points=values.map((v,i)=>[45+490*i/Math.max(1,values.length-1),151-122*(v-min)/(max-min)]);
  const delta=values[values.length-1]-values[0];
  const gradient="area-"+games[0].id;
  const path=points.map(p=>p.join(",")).join(" ");
  return <div className="pi-chart">
    <div className="pi-row"><div><b>{values.at(-1)}</b> last recorded</div>
      <small>{games[0].site} · {games[0].format}</small></div>
    <svg viewBox="0 0 580 196" aria-label={"Rating chart for "+games[0].player}>
      <defs><linearGradient id={gradient} x2="0" y2="1"><stop stopColor="currentColor" stopOpacity=".3"/><stop offset="1" stopColor="currentColor" stopOpacity="0"/></linearGradient></defs>
      {[0,.5,1].map(f=><g key={f}><path d={"M40 "+(151-122*f)+"h520"} stroke="var(--border)" strokeDasharray="4 5"/><text x="1" y={155-122*f}>{Math.round(min+(max-min)*f)}</text></g>)}
      <polygon fill={"url(#"+gradient+")"} points={path+" "+points.at(-1)![0]+",165 45,165"}/>
      <polyline points={path} fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"/>
      {points.map(([x,y],i)=>i%step===0||i===games.length-1?<a key={games[i].id} href={"/games/"+games[i].id} aria-label={"Replay vs "+games[i].opponent}>
        <title>{date(games[i])+" · "+values[i]}</title><circle cx={x} cy={y} r="5" fill="currentColor" stroke="var(--bg-card)" strokeWidth="2"/>
        {(i===games.length-1||games.length-1-i>=step)&&<g textAnchor="middle"><text x={x} y={y-12}>{values[i]}</text><text x={x} y="184">{date(games[i]).slice(0,-5)}</text></g>}
      </a>:null)}
    </svg>
    <div className="pi-row"><small>{games.length} games · {games[0].date.slice(0,4)}{games.at(-1)!.date.slice(0,4)!==games[0].date.slice(0,4)?"–"+games.at(-1)!.date.slice(0,4):""}</small>
      <em>{delta>0?"+":""}{delta} first to last</em></div>
  </div>;
}

function Rows({games}:Games) {
  return <>{games.map(g=><Link key={g.id} className="pi-line" href={"/games/"+g.id}>
    <span>{g.opponent} {g.other?"("+g.other+")":""}<small>{g.site} · {date(g)} · {g.clock}</small></span>
    <span>{g.result==="win"?"Won":g.result==="loss"?"Lost":"Draw"}{g.mate?" by mate":""}<small>As {g.color} · {g.moves} moves</small></span>
    <ChevronRight size={16}/>
  </Link>)}</>;
}
function Results({games,field}:Games & {field:"color"|"format"|"site"}) {
  return <>{groups(games,g=>g[field]).map(([key,list])=><div className="pi-split" key={key}>
    <div className="pi-row"><b className="capitalize">{key}</b><small>{wins(list)} / {list.length} wins · {rate(list)}%</small></div>
    <progress value={rate(list)} max={100} aria-label={key+" win rate"}/>
  </div>)}</>;
}
function Openings({games,limit}:Games & {limit?:number}) {
  return <>{groups(games,g=>g.opening).slice(0,limit).map(([name,list])=><details key={name}>
    <summary className="pi-line"><span>{name}<small>{list.length} {list.length===1?"game":"games"}</small></span><em>{rate(list)}% wins</em><ChevronRight size={16}/></summary>
    <Rows games={list}/>
  </details>)}</>;
}

function Practice({game}:{game:Game}) {
  const [mode,setMode]=useState<"ready"|"play"|"retry"|"correct"|"solution">("ready");
  const point=game.review!.key!;
  const reveal=mode==="solution"||mode==="correct";
  return <section className="pi-practice">
    <div className="pi-row"><em className="pi-cap"><Crosshair size={16}/> Position to practice</em><small>Move {point.move}</small></div>
    <h2>Find the best move</h2><p className="capitalize">{game.color} to play <span className="normal-case">· vs {game.opponent}</span></p>
    <div className="pi-board"><ChessBoard fen={point.fen} orientation={game.color} viewOnly={reveal}
      showBestMoveArrow={reveal} bestMoveArrow={{from:point.uci.slice(0,2),to:point.uci.slice(2,4)}}
      onMove={(from,to,promotion)=>setMode(from+to+(promotion??"")===point.uci?"correct":"retry")}/></div>
    {mode==="ready"?<button className="pi-primary" onClick={()=>setMode("play")}>Try the position <ArrowRight size={17}/></button>:reveal?
    <><b role="status">{mode==="correct"?"Correct! ":"Stockfish recommends "}{point.san}</b><p>You played {point.played}. Engine line: {point.line}</p>
      <button onClick={()=>setMode("play")}>Try again</button></>:
    <><p role="status">{mode==="retry"?"Stockfish prefers another move. Try again.":"Tap or drag a piece to play your move."}</p>
      <button onClick={()=>setMode("solution")}>Show solution</button></>}
    <Link className="pi-link" href={"/games/"+game.id}>Replay this game <ArrowRight size={15}/></Link>
  </section>;
}

function Training({games}:Games) {
  const key="chessmind-plan-"+games.map(g=>g.id).join("-");
  const [done,setDone]=useState(()=>{
    try { return localStorage.getItem(key)??"0000"; } catch { return "0000"; }
  });
  const [persistent,setPersistent]=useState(true);
  return <section><h2>Four weeks of practice</h2><p>{persistent?"Progress is saved on this device for this selection.":"Progress is available only while this page stays open."}</p>
    <progress max={4} value={done.split("1").length-1} aria-label="Training progress"/>
    {["Name the opponent’s best reply before each move in your reviewed games.","Try three practice positions without revealing the answers.","Compare two opening lines. Identify where your plans changed.","Play a slower game. Check for loose pieces before every move."].map((t,i)=>
      <label className="pi-task" key={t}><input type="checkbox" checked={done[i]==="1"} onChange={e=>{
        const next=done.slice(0,i)+(e.target.checked?"1":"0")+done.slice(i+1);setDone(next);
        try { localStorage.setItem(key,next); } catch { setPersistent(false); }
      }}/><span>Week {i+1}<small>{t}</small></span></label>)}
  </section>;
}
export function Panels({games,tab,go,demo}:Games & {tab:Tab;go:(t:Tab)=>void;demo:boolean}) {
  const [chosen,choose]=useState("");
  const rated=byRating(games);
  const recent=[...games].reverse();
  const reviews=games.filter(g=>g.review);
  const candidates=reviews.filter(g=>g.review?.key).sort((a,b)=>loss(b)-loss(a));
  const game=candidates.find(g=>g.id===chosen)??candidates[0];
  const top=candidates[0];
  const lead=reviews.filter(g=>g.review?.lead);
  const totals=[0,1,2].map(i=>reviews.reduce((n,g)=>n+g.review!.phases[i],0));
  const opening=groups(games,g=>g.opening)[0];
  const best=games.filter(g=>g.result==="win"&&g.other).sort((a,b)=>b.other!-a.other!)[0];
  const practice=game?<Practice key={game.id} game={game}/>:<section><h2>Practice your moves</h2>
    <p>No reviewed mistakes available. Open a game, run analysis and revisit this page.</p><Rows games={recent.slice(0,2)}/></section>;
  const jump=(t:Tab,label:string)=><button className="pi-link" onClick={()=>go(t)}>{label}<ArrowRight size={15}/></button>;
  const coverage=<p>{reviews.length} of {games.length} games with engine analysis. {demo?"Stockfish scanned positions up to depth 10, then rechecked two candidate moves per game up to depth 16.":"Saved analysis is checked for the latest 12 imported games."}</p>;
  const observation=top?<p>Against {top.opponent}, move {top.review!.key!.move} cost an estimated {loss(top)} percentage points of win chance. {top.result==="win"?"You still won. Compare the reply you faced with other possibilities.":"Try the position again before checking the engine line."}</p>:coverage;
  const queue=<section><h2>Moves worth another look</h2>{coverage}
    {candidates.map(g=><button key={g.id} className="pi-line" aria-pressed={game?.id===g.id} onClick={()=>{choose(g.id);document.querySelector(".pi-practice")?.scrollIntoView({block:"center"});}}>
      <span>{g.opponent}<small>{date(g)} · As {g.color}</small></span><span>Move {g.review!.key!.move} · {g.review!.key!.played}<small>−{loss(g)} percentage points</small></span><ChevronRight size={16}/></button>)}</section>;
  switch(tab) {
    case "Ratings":return <><div className="pi-two">{rated.map(([label,list])=><section key={label}><h2>{label}</h2><RatingChart games={list}/>
      <p>Highest recorded here · {Math.max(...list.map(g=>g.rating!))}</p></section>)}</div>
      <p>{rated.length?"Select a point to replay. Ratings are shown before each selected game, separately for each platform and format.":"No recorded ratings available for this selection."}</p></>;
    case "Openings":return <div className="pi-grid"><section><h2>Opening results</h2><p>Select an opening to see the games.</p><Openings games={games}/></section>
      <div className="pi-stack"><section><h2>Results by color</h2><Results games={games} field="color"/></section>
      <section><h2>Results by format</h2><Results games={games} field="format"/></section></div></div>;
    case "Weaknesses":return <div className="pi-grid"><div className="pi-stack"><section><h2>Where large swings happened</h2>
      <p>Moves that cost at least 20 percentage points of estimated win chance.</p>
      {totals.map((n,i)=><div className="pi-split" key={i}><div className="pi-row"><b>{["Moves 1–10","Moves 11–30","Move 31 onward"][i]}</b>{n}</div><progress value={n} max={Math.max(1,...totals)} aria-label={"Phase "+(i+1)}/></div>)}
      <p>{lead.length?"You won "+wins(lead)+" of "+lead.length+" reviewed games where you had a clear advantage on your turn.":"No clear advantages recorded in reviewed positions."}</p></section>
      {queue}</div>{practice}</div>;
    case "Activity":return <><section><h2>Activity calendar</h2><p>Highlighted days contain games. Select a day to see the opponents.</p>
      {groups(games,g=>g.date.slice(0,7)).sort(([a],[b])=>a.localeCompare(b)).map(([month,list])=>
        <div className="pi-month" key={month}><b>{month}</b><div>{Array.from({length:new Date(+month.slice(0,4),+month.slice(-2),0).getDate()},(_,i)=>{
          const day=list.filter(g=>Number(g.date.slice(-2))===i+1);
          return day.length?<button key={i} title={date(day[0])} onClick={()=>choose(day[0].date)} aria-label={date(day[0])}>{i+1}</button>:<span key={i}>{i+1}</span>;
        })}</div></div>)}
      <Rows games={games.filter(g=>g.date===chosen)}/></section>
      <div className="pi-two">{groups(games,g=>g.date.slice(0,4)).map(([year,list])=><section key={year}><h2>{year} in review</h2>
        <p>{wins(list)} wins in {list.length} games · Most played opening: {groups(list,g=>g.opening)[0][0]}</p>
        <h3>Longest game</h3><Rows games={list.slice().sort((a,b)=>b.moves-a.moves).slice(0,1)}/></section>)}</div>
      <section><h2>Playing log</h2>{recent.map(g=><div key={g.id} className="pi-row"><small>{date(g)}</small><small>{g.clock}</small><small>{g.time?g.time+" UTC":"Time unavailable"}</small></div>)}</section></>;
    case "Opponents":return <section><h2>Opponent history</h2><p>Select any game to replay and explore alternatives.</p>
      {groups(recent,g=>g.site+" · "+g.opponent).map(([name,list])=>list.length===1?<Rows key={name} games={list}/>:<details key={name}><summary>{name} · {wins(list)} wins in {list.length} games</summary><Rows games={list}/></details>)}</section>;
    case "Training":return <div className="pi-grid"><div className="pi-stack"><Training games={games}/>{queue}</div>{practice}</div>;
    case "Coach report":return <><Stats games={games}/><section className="pi-report"><em className="pi-cap"><Sparkles size={17}/> Statistical coaching report</em>
      <h2>What your results show</h2><p>You won {wins(games)} of {games.length} games in this selection. {best&&"Your highest-rated win here was against "+best.opponent+" ("+best.other+") on "+best.site+"."} Keep time controls and rating pools separate when comparing results.</p>
      <h2>Playing style</h2><p>You finished {games.filter(g=>g.mate&&g.result==="win").length} games with checkmate. {opening[0]} appeared in {opening[1].length} games, with {wins(opening[1])} wins. A selection of games can overrepresent memorable finishes.</p>
      <h2>What to practice first</h2>{observation}{coverage}
      <div className="pi-row">{jump("Training","Start training")}{jump("Weaknesses","Review evidence")}</div>
      <h2>Questions about your games</h2>
      <details><summary>Which opening comes up most?</summary><Rows games={opening[1]}/></details>
      <details><summary>Where do I lose my advantage?</summary><p>{lead.length-wins(lead)} of {lead.length} reviewed games with a clear lead ended without a win.</p><Rows games={lead.filter(g=>g.result!=="win")}/></details>
      <details><summary>What should I practice?</summary><p>Before committing to a move, find your opponent’s most forcing reply. Compare your choice with Stockfish in the training queue.</p>{jump("Training","Open practice queue")}</details>
    </section></>;
    default:return <><Stats games={games}/><div className="pi-grid"><div className="pi-stack"><section><div className="pi-row"><h2>Rating history</h2>{jump("Ratings","All charts")}</div>
      {rated.length?<RatingChart games={rated[0][1]}/>:<p>No recorded ratings in these games.</p>}</section>
      <section><div className="pi-row"><h2>Your openings</h2>{jump("Openings","Explore")}</div><Openings games={games} limit={3}/></section></div>
      <div className="pi-stack">{practice}<section><h3><Sparkles size={16}/> Coach’s observation</h3>{observation}{jump("Coach report","Read my report")}</section></div></div>
      <section><div className="pi-row"><h2>Recent games</h2>{jump("Opponents","All opponents")}</div><Rows games={recent.slice(0,4)}/></section></>;
  }
}
