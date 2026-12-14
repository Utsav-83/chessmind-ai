import React,{useRef,useState} from "react";
import {Chess} from "chess.js";
import {ReplayBoard} from "../../components/analysis/ReplayBoard";
import {ChessBoard} from "../../components/newui/board/ChessBoard";
import {ChessLoader} from "../../components/ChessLoader";
import {trainMove,type Trial} from "../insights/bulkActions";
import {PersonalBoard} from "../insights/PersonalBoard";
import type {PersonalPuzzle} from "../insights/personal";
import type {OpeningRow} from "../insights/repertoire";
import {openingName,score,type Attempt,type Level,type Source} from "./training";
import {PositionCoach,feedback} from "./PositionCoach";

export type Drill={mode:"mistakes";item:Source["candidates"][number]}|
  {mode:"openings";item:OpeningRow}|{mode:"puzzles";item:PersonalPuzzle};
type Props={id:string;tasks:Drill[];level:Level;save:(a:Attempt)=>void;exit:()=>void;provider?:string};
type Log=(won:boolean,theme:string,key:string,deviation?:string)=>void;
export function Session({id,tasks,level,save,exit,provider}:Props){
  const ended=useRef(false);
  const [index,setIndex]=useState(0);
  const [results,setResults]=useState<Attempt[]>([]);
  const [summary,setSummary]=useState(false);
  const [started,setStarted]=useState(()=>Date.now());
  const task=tasks[index];
  const last=index===tasks.length-1;
  const label=last?"Session summary":"Next position";
  const logged=results.length>index;
  const finish:Log=(won,theme,key,deviation)=>{
    if(logged||ended.current) return;
    const attempt={mode:task.mode,at:Date.now(),seconds:Math.max(1,Math.round((Date.now()-started)/1000)),key,won,theme,deviation};
    setResults([...results,attempt]);
    save(attempt);
  };
  function next(){
    if(last) setSummary(true);
    else {setIndex(index+1);setStarted(Date.now());}
  }
  if(summary) return <section className="tr-box tr-summary">
    <small>Session summary</small>
    <h2>{results.filter(r=>r.won).length} of {results.length} completed without help</h2>
    <p>{score(results)}% independent · {results.reduce((n,r)=>n+r.seconds,0)} seconds total</p>
    {results.map((a,i)=><div key={i} className="tr-row"><b>{i+1}. {a.theme}</b><span>{a.won?"Independent":"Review again"} · {a.seconds}s</span></div>)}
    <button className="primary" onClick={exit}>Back to training</button>
  </section>;
  return <>
    <div className="tr-row"><b>{task.mode==="openings"?"Opening trainer":task.mode==="puzzles"?"Daily puzzles":"Training room"} · {index+1} of {tasks.length}</b>
      <button onClick={()=>{ended.current=true;if(results.length)setSummary(true);else exit();}}>End session</button></div>
    <progress max={tasks.length} value={results.length} aria-label="Completed positions"/>
    {task.mode==="puzzles"?<PersonalBoard key={index} practiceOnly puzzle={task.item} id={id} next={next} nextLabel={label}
      finish={(won,themes=[])=>finish(won,themes.join(", ").replaceAll("_"," "),task.item.key)}/>:
      <Play key={index} task={task} finish={finish} logged={logged} level={level} next={next} label={label} provider={provider}/>}
  </>;
}

function Play({task,level,finish,next,label,provider,logged}:{task:Exclude<Drill,{mode:"puzzles"}>;level:Level;
  finish:Log;next:()=>void;label:string;provider?:string;logged:boolean}){
  const row=task.mode==="openings"?task.item:null;
  const pos=task.mode==="mistakes"?task.item:null;
  const color=row?.game.color??pos!.color;
  const start=color==="White"?0:1;
  const initial=()=>{
    if(pos) return pos.fen;
    const b=new Chess();
    if(start) b.move(row!.moves[0]);
    return b.fen();
  };
  const [study,setStudy]=useState(false);
  const [flip,setFlip]=useState(color==="Black");
  const [fen,setFen]=useState(initial);
  const [history,setHistory]=useState<string[]>(()=>row?.moves.slice(0,start)??[]);
  const [hints,setHints]=useState<string[]>([]);
  const [arrow,setArrow]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [assisted,setAssisted]=useState(false);
  const [lineDone,setLineDone]=useState(false);
  const [firstMiss,setFirstMiss]=useState("");
  const [deviation,setDeviation]=useState("");
  const [decision,setDecision]=useState<{recorded?:string;fen:string;uci:string;result:Trial}>();
  const [typed,setTyped]=useState("");
  const board=new Chess(fen);
  const target=row?.moves[history.length]??"";
  const title=row?openingName(row):pos!.missed?"Missed mate":pos!.number<=10?"Opening decision":"Critical decision";
  const key=row?row.game.id:pos!.key;
  const wrong=pos&&!history.length&&!hints.length&&!decision?pos.played:"";
  const shown=arrow||wrong;
  function back(){
    const steps=(history.length-start)%2===1?1:2;
    const prev=history.slice(0,Math.max(start,history.length-steps));
    const game=new Chess();
    for(const m of prev)game.move(m);
    setHistory(prev);setFen(game.fen());setLineDone(false);setDecision(undefined);
    setArrow("");setHints([]);setDeviation("");setError("");setTyped("");setAssisted(true);
  }
  function reset(){
    setFen(initial());setHistory(row?.moves.slice(0,start)??[]);
    setHints([]);setArrow("");setDecision(undefined);setLineDone(false);setDeviation("");setError("");setTyped("");
  }
  async function play(action:string){
    if(busy||lineDone) return;
    setError("");setBusy(true);
    try{
      const result=await trainMove(fen,action,target);
      if("error" in result){setError(result.error);return;}
      if("hint" in result){
        setHints([...hints,result.hint]);setArrow(result.arrow??"");setAssisted(true);return;
      }
      setTyped("");setDecision({fen,uci:action,result,recorded:row?target:history.length===0?pos?.played:undefined});setHints([]);setArrow("");
      if(row){
        if(result.played!==target){
          if(!firstMiss)setFirstMiss("Move "+(1+Math.floor(history.length/2))+" · You tried "+result.played+" instead of "+target);
          setDeviation("Different line. Your game continued with "+target+". Try that move to continue.");
          setAssisted(true);return;
        }
        setDeviation("");
        const moves=row.moves.slice(history.length,history.length+2);
        for(const m of moves) board.move(m);
        setHistory([...history,...moves]);setFen(board.fen());
        if(history.length+moves.length>=row.moves.length){setLineDone(true);finish(!assisted,title,key,firstMiss);}
      }else{
        finish(result.good&&!assisted,title,key);
        setFen(result.fen);
        setHistory([...history,result.played,...(result.reply?[result.reply]:[])]);
        if(result.end!=="*") setLineDone(true);
      }
    }catch{setError("Could not check the move. Retry from this position.");}
    finally{setBusy(false);}
  }
  return <div className="tr-work">
    <div>
      {wrong&&pos&&<p className="mb-3"><strong>In your game you played {new Chess(pos.fen).move(wrong).san}.</strong> The red arrow shows your move. It cost {Math.round(pos.loss)} win-chance points. Check threats and try a better move.</p>}
      {study?<ReplayBoard key={fen} fen={fen} flipped={flip} onFlip={()=>setFlip(!flip)}/>:<div className="tr-board"><ChessBoard fen={fen} orientation={color==="White"?"white":"black"} viewOnly={lineDone||busy}
        onMove={(a,b,p)=>void play(a+b+(p??""))} mistakeArrow={!!wrong} showBestMoveArrow={!!shown}
        bestMoveArrow={shown?{from:shown.slice(0,2),to:shown.slice(2,4)}:null}/></div>}
      <div className="tr-moves">{history.join(" ")||"Choose your move on the board."}</div>
    </div>
    <section className="tr-box">
      <small>{title} · vs {row?.game.opponent??pos?.opponent}{pos?" · Move "+pos.number:""}</small>
      <h2>{lineDone?row?"Line complete":"Game over · "+decision?.result.end:color+" to move"}</h2>
      <p>{row?"Recall your recorded moves. Your opponent follows the game.":logged?"Keep playing against Stockfish, retry or move on. Only the first decision counts.":"Find a better move than in your game. Stockfish will respond."}</p>
      {row&&<div className="tr-actions">
        <button disabled={busy} onClick={()=>{setStudy(!study);setAssisted(true);}}>{study?"Resume recall":"Explore with Stockfish"}</button>
        <button disabled={busy||history.length<=start} onClick={back}>Take back</button>
      </div>}
      {study&&<p>{target?"Recorded move: "+target+". ":""}Play either side, select a suggested line or undo a move. Your recorded line stays intact. Exploring counts as help.</p>}
      {!study&&!lineDone && <form className="tr-actions" onSubmit={e=>{
        e.preventDefault();
        try{const move=new Chess(fen).move(typed.trim());void play(move.lan);}
        catch{setError("Enter a legal move in chess notation.");}
      }}>
        <input aria-label="Enter a move" placeholder="Type a move" value={typed} onChange={e=>setTyped(e.target.value)} disabled={busy}/>
        <button disabled={!typed.trim()||busy}>Play</button>
        <button disabled={busy||hints.length===3} onClick={()=>void play("hint"+(hints.length+1))} type="button">Hint {hints.length}/3</button>
      </form>}
      {busy && <ChessLoader label="Stockfish is checking the position…"/>}
      {error && <p role="alert">{error}</p>}
      {hints.length>0 && <p role="status">{hints.at(-1)}</p>}
      {decision && <div className="tr-result" role="status">
        <b>{row?deviation||"You matched the recorded move.":decision.result.good?"Strong decision":"Review this move"}</b>
        <p>{decision.result.played} · {feedback(decision.result,level)}</p>
        {pos&&decision.recorded&&<p>In your game you played {new Chess(pos.fen).move(pos.played).san}.</p>}
        <details><summary>Compare Stockfish’s line</summary>{decision.result.line}</details>
      </div>}
      <div className="tr-actions">
        <button disabled={busy} onClick={reset}>Retry position</button>
        <button className="primary" disabled={busy} onClick={()=>{if(!logged) finish(false,title,key,firstMiss);next();}}>{logged?label:"Skip & review later"}</button>
      </div>
      {decision && <PositionCoach key={decision.fen+decision.uci} decision={decision} level={level} provider={provider}/>}
    </section>
  </div>;
}
