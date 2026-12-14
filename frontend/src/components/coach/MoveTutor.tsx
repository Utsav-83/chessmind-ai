"use client";

import React,{useState} from "react";
import type {components} from "../../api/schema";
import {Chess} from "chess.js";
import {respond} from "../analysis/review";
import {trainMove,askMove,type Trial} from "../../app/insights/bulkActions";
import {ChessLoader} from "../ChessLoader";

type Position=components["schemas"]["PositionAnalysis"];
type Move=components["schemas"]["Move"];
type Reply=Awaited<ReturnType<typeof askMove>>;

export function MoveTutor({move,positions=[]}:{move?:Move;positions?:Position[]}) {
  return <section id="move-coach" className="mt-6 rounded-card border border-line bg-card p-5" aria-label="Selected move coach">
    <h2 className="text-lg font-semibold">Move coach</h2>
    {move ? <Question key={move.ply} move={move} positions={positions}/> :
      <p className="mt-2 text-sm text-muted">Select a move from the game to ask about it or compare it with Stockfish.</p>}
  </section>;
}

function Question({move,positions}:{move:Move;positions:Position[]}){
  const [question,setQuestion]=useState("");
  const [result,setResult]=useState<Reply>();
  const [focus,setFocus]=useState<Trial>();
  const [asked,setAsked]=useState("");
  const [pending,setPending]=useState(false);
  const parts=move.fen_before.split(" ");
  const label="Move "+(Number(parts[5])||Math.ceil(move.ply/2))+" · "+(parts[1]==="b"?"Black":"White")+" · "+move.san;
  async function send(){
    if(pending) return;
    setPending(true);
    setResult(undefined);
    try{
      const q=question.trim();
      setAsked(q);
      const follow=/reply|respond|next|then|after that|continuation|follow up/i.test(q);
      const original=/original|recorded|my game/i.test(q);
      const answer=(text:string)=>setResult({answer:text,ai:false,line:"",exercise:""});
      if(/how many|no blunders|no mistakes|any mistakes|any blunders|biggest|worst|accuracy|summary|move\s*\d+/i.test(q)){
        answer(positions.length?respond(positions,q,move.ply).text:"Start game analysis first so I can check the whole game.");return;
      }
      const alt=q.match(/(?:^|\s)([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|O-O(?:-O)?)(?=[?!.,\s]|$)/)?.[1];
      if(!alt&&follow&&!original&&focus){
        answer(focus.reply?"After "+focus.played+", Stockfish expects "+focus.reply+". "+focus.continuation:"The game ends after "+focus.played+".");
        return;
      }
      if(alt||follow||original){
        let uci:string;
        try{uci=alt?new Chess(move.fen_before).move(alt).lan:move.uci;}catch{answer("I can’t play "+alt+" before this move. Check the notation or select another position.");return;}
        const r=await trainMove(move.fen_before,uci);
        if("played" in r){
          setFocus(r);
          if(follow)answer(r.reply?"After "+r.played+", Stockfish expects "+r.reply+". "+r.continuation:"The game ends after "+r.played+".");
          else answer(r.played+(r.reply?" allows "+r.reply+".":" ends the game.")+
            (r.played===r.best?" This is Stockfish’s first choice.":" Stockfish prefers "+r.best+".")+
            " Estimated loss "+r.loss.toFixed(1)+" points. Best line: "+r.line);
        }
        else answer("Could not check this alternative. Try again.");
        return;
      }
      const analysed=positions.find(p=>p.ply===move.ply);
      if(analysed&&/best|better|instead|was (it|this|that)|mistake|blunder/i.test(q)){
        answer("Stockfish classified "+move.san+" as "+analysed.label+". "+respond(positions,"this move",move.ply).text);
        setFocus(undefined);return;
      }
      if(q&&!/best move|better move|instead|why (this|that|was|is|did)|mistake|blunder|explain (this|that|the move)|exercise|practice|improve|alternative/i.test(q)){
        answer("I can’t verify that from this position. Ask for a better move, an opponent reply or a specific alternative.");return;
      }
      setFocus(undefined);
      setResult(await askMove(move.fen_before,move.uci,question.trim() || "Explain this move and suggest an exercise."));
    } catch {
      setResult({error:"Connection interrupted. Try again."});
    } finally {setPending(false);}
  }
  return <>
    <p className="mt-2 font-medium text-move-best">{label}</p>
    <form className="mt-3 flex flex-wrap gap-2" onSubmit={event=>{event.preventDefault();void send();}}>
      <input aria-label="Question about this move" className="min-w-0 flex-1 rounded-control border border-line bg-card px-3 py-2 text-sm"
        value={question} maxLength={400} onChange={e=>setQuestion(e.target.value)} disabled={pending}
        placeholder="What could my opponent play next?"/>
      <button type="submit" className="rounded-control bg-accent px-4 py-2 text-sm font-semibold text-accent-text disabled:opacity-60"
        disabled={pending}>{pending?"Checking…":question.trim()?"Ask coach":"Explain with NVIDIA"}</button>
    </form>
    <p className="mt-2 text-xs text-muted">Try “What if I played Nf3?” or “What happens next?” Alternatives and game totals stay local. Other move explanations may send your question to NVIDIA for topic and exercise selection.</p>
    {pending && <ChessLoader label="Checking the position and asking NVIDIA…"/>}
    {result && ("error" in result ? <p role="alert" className="mt-3 text-error">{result.error}</p> :
      <div className="mt-4 space-y-2 rounded-control border border-line p-3 text-sm" role="status">
        {asked&&<p className="font-medium">{asked}</p>}
        <strong>{result.ai?"NVIDIA · AI-assisted":"Local coach"} · Stockfish</strong>
        {result.reason && <p className="text-muted">{result.reason}</p>}
        <p>{result.answer}</p>
        {result.exercise && (!asked||/exercise|practice|train|improve/i.test(asked)) && <p><strong>Try this. </strong>{result.exercise}</p>}
        {result.line && <details><summary className="cursor-pointer text-move-best">Stockfish line from before the move</summary>
          <p className="mt-1">{result.line}</p></details>}
      </div>)}
  </>;
}
