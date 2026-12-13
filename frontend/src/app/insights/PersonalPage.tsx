"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {savedReviews} from "./bulkActions";
import {PersonalBoard} from "./PersonalBoard";
import {PersonalTraining,trainingKey} from "./PersonalTraining";
import {nextPuzzle,record,type Progress,type Deck,type PersonalPuzzle} from "./personal";

export function PersonalPage(){
  const [source,setSource]=useState<{id:string;username:string}|null>();
  const [active,setActive]=useState<PersonalPuzzle>();
  const [deck,setDeck]=useState<Deck>();
  const [progress,setProgress]=useState<Progress>({});
  const [warning,setWarning]=useState("");
  useEffect(()=>{
    try {
      const saved=JSON.parse(sessionStorage.getItem(trainingKey)??"null");
      if(typeof saved?.id!=="string" || typeof saved?.username!=="string") {
        void savedReviews().then(rows=>setSource(rows[0]??null)).catch(()=>setSource(null));
        return;
      }
      setSource(saved);
      setProgress(JSON.parse(sessionStorage.getItem("personal-progress:"+saved.id)??"{}")??{});
    } catch {setSource(null);}
  },[]);
  function start(data:Deck) {
    const current={...progress,...data.progress};
    setProgress(current);
    setDeck({...data,progress:undefined});
    setActive(nextPuzzle(data.puzzles,current,Date.now()));
  }
  function finish(won:boolean){
    if(!active || !source) return;
    const updated=record(progress,active.key,won,Date.now());
    setProgress(updated);
    try {sessionStorage.setItem("personal-progress:"+source.id,JSON.stringify(updated));}
    catch {setWarning("Browser storage unavailable. Reopen the saved review to recover progress.");}
  }
  const due=deck && !active?Math.min(...deck.puzzles.map(p=>progress[p.key]?.due??0)):0;
  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-bold">My game puzzles</h1>
      <Link className="text-accent" href="/puzzles">Standard puzzles</Link>
    </div>
    {warning && <p role="alert">{warning}</p>}
    {active && deck ? <>
      <p className="mt-3 text-muted">{source?.username} · {deck.puzzles.filter(p=>progress[p.key]).length} of {deck.puzzles.length} attempted</p>
      <PersonalBoard id={source!.id} key={active.key} puzzle={active} finish={finish} next={()=>start(deck)}/>
    </>:<>
      {due>0 && <p role="status" className="mt-4">Caught up! Next review {new Date(due).toLocaleString()}.</p>}
      {source ? <PersonalTraining {...source} onPlay={start}/>:
        source===null && <p className="my-5">Complete a new Stockfish analysis in Player Insights to generate puzzles from your own games.</p>}
      <p className="my-3 text-sm text-muted">Missed and assisted puzzles return after 10 minutes. Independent solves return after 1, 3, 7 and 14 days with your saved review.</p>
      <Link href="/insights" className="text-accent">Open Player Insights →</Link>
    </>}
  </>;
}
