"use client";

import {ChessLoader} from "../../components/ChessLoader";
import {useEffect,useMemo,useRef,useState} from "react";
import {Chess} from "chess.js";
import {BookOpen} from "lucide-react";
import {ChessBoard} from "../../components/newui/board/ChessBoard";
import {EvalBar} from "../../components/analysis/EvalBar";
import {EngineLines,useLiveAnalysis} from "../../components/analysis/LiveAnalysis";
import {getRepertoire} from "./bulkActions";
import {branches,repertoire} from "./repertoire";

type Report=Awaited<ReturnType<typeof getRepertoire>>;
type Group=ReturnType<typeof repertoire>["groups"][number];
const notation=(line:string[])=>line.map((m,i)=>i%2?m:(i/2+1)+". "+m).join(" ");

function Explorer({group,base}:{group:Group;base:string}){
  const [line,setLine]=useState<string[]>([]);
  const boardRef=useRef<HTMLDivElement>(null);
  function jump(moves:string[]){
    setLine(moves);
    boardRef.current?.scrollIntoView?.({block:"center"});
  }
  const [limit,setLimit]=useState(3);
  const board=useMemo(()=>{
    const b=new Chess();
    for(const m of line) b.move(m);
    return b;
  },[line]);
  const playable=group.items.some(r=>r.moves.length);
  const flipped=group.items[0].game.color==="Black";
  const options=branches(group.items,line);
  const inBook=group.items.some(r=>line.every((m,i)=>r.moves[i]===m));
  const analysis=useLiveAnalysis(board,playable);
  const {best,arrow,evaluation}=analysis;
  function play(from:string,to:string,promotion?:string){
    const move=new Chess(board.fen()).move({from,to,promotion});
    setLine([...line,move.san]);
  }
  return <div className="pi-explorer">
    <h4>{group.name}</h4>
    <p>{group.items.length} {group.items.length===1?"game":"games"} · {group.wins} W / {group.draws} D / {group.losses} L · {group.errors} opening errors</p>
    {group.repeated.map(({row,error,count})=><p key={row.game.id+"-"+error.number}>
      <strong>Recurring mistake</strong> · Move {error.number}, {error.played} in the same line in {count} games.
      Review the alternative {error.best} from the example against {row.game.opponent}.
    </p>)}
    {playable && <div className="pi-actions">
      <select aria-label="Replay a game" value="" onChange={e=>{
        const row=group.items.find(r=>r.game.id===e.target.value);
        if(row) jump(row.moves);
      }}>
        <option value="">Replay a game through move 10…</option>
        {group.items.filter(r=>r.moves.length).map(({game})=><option key={game.id} value={game.id}>
          vs {game.opponent} · {game.openingName||game.opening} · {game.result}
        </option>)}
      </select>
    </div>}
    {playable && <div className="pi-two" ref={boardRef}>
      <div>
        <div className="pi-board-pair">
          <EvalBar flipped={flipped} evaluation={evaluation}/>
          <ChessBoard fen={board.fen()} orientation={flipped?"black":"white"} viewOnly={board.isGameOver()}
            onMove={play} showBestMoveArrow={arrow && !analysis.over}
            bestMoveArrow={best && {from:best.move.slice(0,2),to:best.move.slice(2,4)}}/>
        </div>
        <div className="pi-actions">
          <button disabled={!line.length} onClick={()=>setLine(line.slice(0,-1))}>Previous move</button>
          <button disabled={!options.length} onClick={()=>setLine([...line,options[0].san])}>Next move</button>
          <button onClick={()=>setLine([])}>Reset board</button>
        </div>
        <p aria-live="polite">{!line.length?"Starting position":(inBook?"Recorded line · ":"Your variation · ")+notation(line)}</p>
      </div>
      <div>
        <h4>{board.isGameOver()?"Game over":board.turn()==="w"?"White to move":"Black to move"}</h4>
        <p>Next move follows the most frequent continuation here. Play either side to test a different idea.</p>
        <div className="pi-branches">
          {options.map(o=><button key={o.san} onClick={()=>setLine([...line,o.san])}>
            <b>{o.san}</b><span>{o.count} {o.count===1?"game":"games"} · {o.wins} W / {o.draws} D / {o.losses} L</span>
          </button>)}
        </div>
        {!options.length && <small>No more recorded moves in this line.</small>}
        <EngineLines analysis={analysis} play={play}/>
      </div>
    </div>}
    <h4>Decisions to revisit</h4>
    {!group.mistakes.length && <p>No saved mistakes, blunders or missed mates in this opening.</p>}
    {group.mistakes.slice(0,limit).map(({row,error,prefix})=><div key={row.game.id+"-"+error.number} className="pi-turn">
      <a className="pi-link" href={base+row.game.id} target="_blank" rel="noopener noreferrer">vs {row.game.opponent} ↗</a>
      <p>Move {error.number} · You played {error.played}. Stockfish preferred {error.best}.
        Win chance dropped {error.loss.toFixed(1)} points.</p>
      <small>Saved line · {error.line}</small>
      {prefix && <div className="pi-actions">
        <button onClick={()=>jump(prefix)}>Before the mistake</button>
        <button onClick={()=>jump([...prefix,error.played])}>Your move · {error.played}</button>
        <button onClick={()=>jump([...prefix,error.best])}>Try {error.best}</button>
      </div>}
    </div>)}
    {limit<group.mistakes.length && <div className="pi-actions"><button onClick={()=>setLimit(limit+5)}>More examples</button></div>}
    {group.errors>group.mistakes.length && <small>Earlier reports kept only the largest opening error per game.</small>}
  </div>;
}

export function OpeningPanel({id,base}:{id:string;base:string}){
  const [open,setOpen]=useState(false);
  const [report,setReport]=useState<Report>();
  const [color,setColor]=useState("White");
  const [families,setFamilies]=useState(true);
  const [format,setFormat]=useState("");
  const [selected,setSelected]=useState("");
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState("");
  const active=useRef(true);
  useEffect(()=>{active.current=true;return ()=>{active.current=false;};},[]);
  async function load(restore=false){
    setLoading(true);setError("");
    try {
      let remaining=report?.missing??0;
      do {
        const data=await getRepertoire(id,restore);
        if(!active.current) return;
        if(data.error){setError(data.error);break;}
        if(!restore && !data.rows.some(r=>r.game.color==="White")) setColor("Black");
        setReport(data);
        if(!restore || !data.missing || data.missing>=remaining) break;
        remaining=data.missing;
      } while(active.current);
    } catch {setError("Unable to read this review. Please retry.");}
    finally {if(active.current) setLoading(false);}
  }
  const rows=useMemo(()=>report?.rows??[],[report]);
  const {groups,total,best,weakest}=useMemo(()=>repertoire(rows,color,format,families),[rows,color,format,families]);
  const group=groups.find(g=>g.name===selected)??groups[0];
  const available=rows.filter(r=>r.moves.length).length;
  return <section className="pi-openings" aria-label="Opening repertoire">
    <div className="pi-row">
      <h3><BookOpen size={18}/> Opening repertoire</h3>
      <div className="pi-actions"><button className="pi-primary" disabled={loading}
        onClick={()=>{if(!open && !report) void load();setOpen(!open);}}>{open?"Close explorer":"Explore openings"}</button></div>
    </div>
    {!open && <p>Compare your openings as White and Black, replay mistakes and try Stockfish alternatives.</p>}
    {open && <>
      {error && <div className="pi-actions" role="alert">{error}<button onClick={()=>void load(!!report)}>Retry</button></div>}
      {loading && <ChessLoader label={report?"Recovering moves from public games…":"Reading the review…"}/>}
      {report && <>
        <p>{rows.length} games in this review · {available} with replayable moves through move 10 or game end.</p>
        {!!report.missing && !loading && <div className="pi-actions">
          <button onClick={()=>void load(true)}>Restore opening moves</button>
          <small>Retrieve the missing moves for {report.missing} older games from the public archive.</small>
        </div>}
        {available+report.missing<rows.length && <small>Some games have no available standard-start line.</small>}
        <div className="pi-actions">
          {["White","Black"].map(side=><button key={side} aria-pressed={side===color}
            onClick={()=>{setColor(side);setSelected("");}}>{side}</button>)}
          <select value={format} aria-label="Opening time control" onChange={e=>{setFormat(e.target.value);setSelected("");}}>
            <option value="">All time controls</option>
            {[...new Set(rows.map(r=>r.game.format))].map(f=><option key={f}>{f}</option>)}
          </select>
          <select aria-label="Opening grouping" value={families?"family":"name"} onChange={e=>{setFamilies(e.target.value==="family");setSelected("");}}>
            <option value="family">Opening families</option>
            <option value="name">Platform names</option>
          </select>
          <small>{total} {total===1?"game":"games"} as {color}</small>
        </div>
        {group ? <>
          <p>Most played · <b>{groups[0].name}</b> ({groups[0].items.length})</p>
          {best && weakest?<p>Highest score · {best.name} ({best.score}%) · Lowest score · {weakest.name} ({weakest.score}%)</p>:
            <p>Rankings need two named openings with different scores and at least three games each.</p>}
          <small>Score counts each win as one and each draw as half. Results are from your side. Families group variations by shared platform name prefixes.</small>
          <div className="pi-book-list" role="group" aria-label="Openings by frequency">
            {groups.map(g=><button key={g.name} aria-pressed={g===group} onClick={()=>setSelected(g.name)}>
              <span><b>{g.name}</b><small>{g.wins} W / {g.draws} D / {g.losses} L · {g.errors} errors</small></span>
              <span><b>{g.score}%</b><small>{g.items.length} {g.items.length===1?"game":"games"}</small></span>
            </button>)}
          </div>
          <Explorer key={color+":"+format+":"+families+":"+group.name} group={group} base={base}/>
        </>:<p>No games in this selection. Try another side or time control.</p>}
      </>}
    </>}
  </section>;
}
