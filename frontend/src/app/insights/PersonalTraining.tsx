"use client";
import {ChessLoader} from "../../components/ChessLoader";
import {useEffect,useState} from "react";
import Link from "next/link";
import {personalDeck} from "./bulkActions";
import type {Deck} from "./personal";

export const trainingKey="chessmind.personalReview";
export function PersonalTraining({id,username,onPlay}:{id:string;username:string;onPlay?:(deck:Deck)=>void}) {
  const [deck,setDeck]=useState<Deck>();
  const [pending,setPending]=useState(true);
  const [error,setError]=useState("");
  const [round,setRound]=useState(0);
  useEffect(()=>{
    let active=true;
    async function load(){
      try {
        let data=await personalDeck(id);
        if(!active) return;
        setDeck(data);
        const target=round?data.puzzles.length+3:3;
        const limit=round?data.checked+8:8;
        while(active && !data.error && data.puzzles.length<target && data.checked<Math.min(limit,data.total)) {
          data=await personalDeck(id,true);
          if(active) setDeck(data);
        }
        if(active && data.error) setError(data.error);
      } catch {
        if(active) setError("Could not reach the puzzle verifier. Try again.");
      } finally {if(active) setPending(false);}
    }
    void load();
    return ()=>{active=false;};
  },[id,round]);
  const count=deck?.puzzles.length??0;
  function remember(){
    try {sessionStorage.setItem(trainingKey,JSON.stringify({id,username}));}
    catch {setError("Enable tab storage to reopen this set from Puzzles.");}
  }
  useEffect(()=>{
    if(count && !onPlay) {
      try {sessionStorage.setItem(trainingKey,JSON.stringify({id,username}));}
      catch { /* The review can still show generation status. */ }
    }
  },[count,id,username,onPlay]);
  return <section className="my-5 rounded-card border border-line bg-card p-5" aria-label="Personalized puzzles">
    <h3 className="text-xl font-semibold">Puzzles from your mistakes</h3>
    <p className="my-2 text-sm text-muted">Replay {username}’s missed chances. Stockfish checks three lines at depths 18 and 22 before adding a puzzle.</p>
    <p role="status">{deck?.legacy && !deck.total?"Run a fresh analysis to save the original positions.":
      !deck?(pending?"Loading positions…":""):!deck.total && !error?"No qualifying mistakes in this review.":
      count+" ready · "+deck.checked+" of "+deck.total+" positions checked"+(pending?" · Verifying…":"")}</p>
    {pending && <ChessLoader label="Puzzle positions checked" completed={deck?.checked} total={deck?.total}/>}
      {!pending && !error && deck && deck.total>0 && !count && <p>No clear winning solution found in the positions checked so far.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="pi-actions mt-3 flex flex-wrap gap-3">
      {!!count && deck && (onPlay?<button className="rounded-control bg-accent px-4 py-2 text-accent-text" onClick={()=>onPlay(deck)}>Start practice</button>:
        <Link className="pi-link" href="/puzzles?personal=1" onClick={remember}>Solve your puzzles →</Link>)}
      {!pending && (error || (deck && deck.checked<deck.total)) &&
        <button className="rounded-control border border-line px-3 py-2" onClick={()=>{setPending(true);setError("");setRound(r=>r+1);}}>
          {error?"Retry verification":"Check more positions"}</button>}
    </div>
  </section>;
}
