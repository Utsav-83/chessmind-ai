"use client";

import React,{useState} from "react";
import type {components} from "../../api/schema";
import {askMove} from "../../app/insights/bulkActions";
import {ChessLoader} from "../ChessLoader";

type Move=components["schemas"]["Move"];
type Reply=Awaited<ReturnType<typeof askMove>>;

export function MoveTutor({move}:{move?:Move}) {
  return <section id="move-coach" className="mt-6 rounded-card border border-line bg-card p-5" aria-label="Selected move coach">
    <h2 className="text-lg font-semibold">Move coach</h2>
    {move ? <Question key={move.ply} move={move}/> :
      <p className="mt-2 text-sm text-muted">Select a move from the game to ask about it or compare it with Stockfish.</p>}
  </section>;
}

function Question({move}:{move:Move}){
  const [question,setQuestion]=useState("");
  const [result,setResult]=useState<Reply>();
  const [pending,setPending]=useState(false);
  const parts=move.fen_before.split(" ");
  const label="Move "+(Number(parts[5])||Math.ceil(move.ply/2))+" · "+(parts[1]==="b"?"Black":"White")+" · "+move.san;
  async function send(){
    if(pending) return;
    setPending(true);
    setResult(undefined);
    try{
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
        disabled={pending}>{pending?"Checking…":question.trim()?"Ask NVIDIA":"Explain with NVIDIA"}</button>
    </form>
    <p className="mt-2 text-xs text-muted">Optional · NVIDIA receives your question to choose a focus and exercise. Stockfish checks the recorded move locally.</p>
    {pending && <ChessLoader label="Checking the position and asking NVIDIA…"/>}
    {result && ("error" in result ? <p role="alert" className="mt-3 text-error">{result.error}</p> :
      <div className="mt-4 space-y-2 rounded-control border border-line p-3 text-sm" role="status">
        <strong>{result.ai?"NVIDIA · AI-assisted":"Local coach"} · Stockfish</strong>
        {result.reason && <p className="text-muted">{result.reason}</p>}
        <p>{result.answer}</p>
        {result.exercise && <p><strong>Try this. </strong>{result.exercise}</p>}
        {result.line && <details><summary className="cursor-pointer text-move-best">Stockfish line from before the move</summary>
          <p className="mt-1">{result.line}</p></details>}
      </div>)}
  </>;
}
