"use client";
import {ChessLoader} from "../../components/ChessLoader";
import {useState} from "react";
import {Chess} from "chess.js";
import {ChessBoard} from "../../components/newui/board/ChessBoard";
import {PuzzleReview} from "../../components/puzzles/PuzzleReview";
import {puzzleMove} from "./bulkActions";
import type {PersonalPuzzle} from "./personal";

const button="rounded-control border border-line px-3 py-2 text-sm hover:bg-raised disabled:opacity-50";
type Props={onTheme?:(themes:string[])=>void;id:string;puzzle:PersonalPuzzle;finish:(won:boolean,themes?:string[])=>void;next:()=>void;practiceOnly?:boolean;nextLabel?:string};
export function PersonalBoard({onTheme,id,puzzle:p,finish,next,practiceOnly=false,nextLabel}:Props) {
  const [history,setHistory]=useState<string[]>([]);
  const [result,setResult]=useState<{played:string;solution:string;explanation?:string;themes:string[]}>();
  const [waiting,setWaiting]=useState(false);
  const [clue,setClue]=useState("");
  const [arrow,setArrow]=useState("");
  const step=history.length;
  const [cursor,setCursor]=useState(0);
  const [hint,setHint]=useState(0);
  const [assisted,setAssisted]=useState(false);
  const [feedback,setFeedback]=useState("");
  const [review,setReview]=useState(false);
  const done=!!result;
  const browsing=step!==cursor;
  const board=new Chess(p.fen);
  for(const move of history.slice(0,cursor)) board.move(move);
  const showArrow=!done && !browsing && !!arrow;
  async function send(action:string) {
    if(done || browsing || waiting) return;
    setWaiting(true);
    try {
      const reply=await puzzleMove(id,p.key,history,action,hint+1,practiceOnly);
      if(!reply) {setFeedback("This review expired. Start a fresh analysis in Player Insights.");return;}
      if(reply.kind==="wrong") {
        setAssisted(true);
        setFeedback("Try again. Look for a stronger move.");
      } else if(reply.kind==="hint") {
        setAssisted(true);
        setHint(hint+1);
        setClue(reply.text);
        setArrow("arrow" in reply && typeof reply.arrow==="string" ? reply.arrow : "");
      } else if(reply.kind==="continue") {
        setHistory([...history,action,reply.reply]);
        setCursor(step+2);
        setHint(0);
        setArrow("");
        setFeedback("Correct. Stockfish has replied. Find your next move.");
      } else {
        setResult(reply);
        onTheme?.(reply.themes);
        setHistory(reply.line);
        setCursor(reply.line.length);
        const independent=!assisted && action!=="show";
        if(practiceOnly) finish(independent,reply.themes);
        else finish(independent);
        setFeedback(action==="show"?"Solution revealed · Try again in 10 minutes.":
          assisted?"Solved with help · Try it again in 10 minutes.":"Solved without help!");
      }
    } catch {setFeedback("Could not check this move. Please try again.");}
    finally {setWaiting(false);}
  }
  if(review && result) return <PuzzleReview start={p.fen} solution={[result.solution]} onClose={()=>setReview(false)} onNext={next}/>;
  return <section className="mt-6 grid items-start gap-6 lg:grid-cols-[1.25fr_1fr]">
    <div className="rounded-card border border-line bg-card p-4">
      <ChessBoard fen={board.fen()} orientation={p.game.color==="Black"?"black":"white"}
        viewOnly={done||browsing||waiting} onMove={(from,to,promotion)=>void send(from+to+(promotion??""))} showBestMoveArrow={showArrow}
        bestMoveArrow={showArrow?{from:arrow.slice(0,2),to:arrow.slice(2,4)}:null}/>
      {waiting && <ChessLoader label="Checking position…"/>}
      {step>0 && <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className={button} disabled={waiting||!cursor} onClick={()=>setCursor(cursor-1)}>Previous</button>
        <span>{cursor} / {step}</span>
        <button className={button} disabled={!browsing} onClick={()=>setCursor(cursor+1)}>Forward</button>
        {browsing && <button className={button} onClick={()=>setCursor(step)}>Latest position</button>}
      </div>}
    </div>
    <div className="space-y-4 rounded-card border border-line bg-card p-5">
      <p className="text-sm text-muted">vs {p.game.opponent} · Move {p.number} · {p.difficulty}</p>
      <h2 className="text-xl font-semibold">{browsing?"Earlier position":done?"Solution":p.game.color+" to move"}</h2>
      <p role="status">{browsing?"Return to the latest position to continue.":feedback||"Can you find a better move than you played?"}</p>
      {!done && !browsing && <>
        {hint>0 && <p>{clue}</p>}
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={waiting||hint===3} onClick={()=>void send("hint")}>Hint · {hint}/3</button>
          <button className={button} disabled={waiting} onClick={()=>void send("show")}>Show solution</button>
        </div>
      </>}
      {done && <>
        <p>You played {result.played} in the game.</p>
        <p className="font-semibold">{result.solution}</p>
        <p>{result.explanation??"Compare the first move with your original choice on the analysis board."}</p>
        <p className="text-sm text-muted">Stockfish depth {p.depth} · Position themes: {result.themes.map(t=>t==="fallback"?"calculation":t.replaceAll("_"," ")).join(" · ")}</p>
        <div className="flex flex-wrap gap-2">
          <button className={button} onClick={()=>setReview(true)}>Analyze position</button>
          <button className="rounded-control bg-accent px-4 py-2 font-semibold text-accent-text" onClick={next}>{nextLabel??"Next puzzle"}</button>
        </div>
      </>}
    </div>
  </section>;
}
