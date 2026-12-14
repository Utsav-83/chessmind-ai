import React,{useState} from "react";
import {Chess} from "chess.js";
import {askMove,trainMove,type Trial} from "../insights/bulkActions";
import {ChessLoader} from "../../components/ChessLoader";
import type {Level} from "./training";

export function feedback(r:Trial,level:Level){
  const reason=r.played.endsWith("#")?"Checkmate.":r.reply.endsWith("#")?
    "After "+r.played+", "+r.reply+" is checkmate.":r.missed?"You missed a forced mate.":
    r.played===r.best?"You found Stockfish’s first choice.":r.good?"This is a playable alternative.":
    "Stockfish found a stronger move.";
  const best=r.played===r.best?"":" Compare with "+r.best+".";
  const reply=r.reply&&!r.reply.endsWith("#")?" Stockfish replies "+r.reply+".":"";
  const loss=level!=="Beginner" && r.loss>=1?" Estimated win chance fell by "+Math.round(r.loss)+" percentage points.":"";
  return reason+best+reply+loss+(level==="Advanced"?" Best line: "+r.line+(r.continuation?" After the reply: "+r.continuation:""):"");
}

type Decision={recorded?:string;fen:string;uci:string;result:Trial};
export function PositionCoach({decision,level,provider}:{decision:Decision;level:Level;provider?:string}){
  const [turns,setTurns]=useState<{q:string;a:string}[]>([]);
  const [focus,setFocus]=useState(decision);
  const [input,setInput]=useState("");
  const [busy,setBusy]=useState(false);
  const [ai,setAI]=useState(false);
  async function send(text:string){
    const q=text.trim();
    if(!q||busy) return;
    setBusy(true);
    let a="";
    try{
      const match=q.match(/(?:^|\s)([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|O-O(?:-O)?)(?=[?!.\s]|$)/);
      if(!match&&!/original|best|instead|reply|next|then|response|after|why|explain|mistake|exercise|practice|improve|better|line/i.test(q)){
        a="I can check a candidate move, its reply or Stockfish’s best line. Which would you like to explore?";
        return;
      }
      let current=focus;
      if(match || /best|instead|original/i.test(q)){
        const san=match?.[1]??(/original/i.test(q)?decision.recorded??decision.result.played:decision.result.best);
        let uci="";
        try{uci=new Chess(decision.fen).move(san).lan;}catch{a="I couldn’t play "+san+" from this position. Use a legal move such as "+decision.result.best+".";}
        if(uci){
          const check=await trainMove(decision.fen,uci);
          if("error" in check) a=check.error;
          else if("played" in check){
            current={...decision,uci,result:check};
            setFocus(current);
          }
        }
      }
      if(!a){
        const r=current.result;
        const local=feedback(r,level);
        if(ai){
          const reply=await askMove(current.fen,current.uci,q);
          a="error" in reply?local+" "+reply.error:
            (reply.ai?"NVIDIA + Stockfish · ":"Stockfish · ")+reply.answer+" "+(reply.exercise??reply.reason??"")+
            (level==="Advanced"?" Line: "+r.line:level==="Intermediate"?" Estimated loss: "+Math.round(r.loss)+" points.":"");
        }else if(/reply|next|then|response|after/i.test(q)){
          a=r.reply?"After "+r.played+", Stockfish plays "+r.reply+"."+(r.continuation?" Continue with "+r.continuation+".":""):"The game ends after "+r.played+".";
        }else a=r.played+" · "+local+(r.continuation&&!r.good?" Watch for "+r.continuation+".":"");
      }
    }catch{a="The coach couldn’t complete the check. Please try again.";}
    finally{setTurns(old=>[...old.slice(-5),{q,a}]);setBusy(false);setInput("");}
  }
  return <div className="tr-coach">
    <b>Ask about {focus.result.played}</b>
    <p>Try another move in chess notation. Follow-ups use the last move you asked about.</p>
    <div className="tr-actions">{["Best move?","What happens next?",decision.recorded?"Original move":"Original attempt"].map(q=>
      <button key={q} disabled={busy} onClick={()=>void send(q)}>{q}</button>)}</div>
    <div role="log">{turns.map(({q,a},i)=><div key={i}><strong>{q}</strong><p>{a}</p></div>)}</div>
    {busy && <ChessLoader label="Checking your question…"/>}
    <form onSubmit={e=>{e.preventDefault();void send(input);}} className="tr-actions">
      <input aria-label="Ask about the position" placeholder={"What if I played "+decision.result.best+"?"} maxLength={400}
        value={input} onChange={e=>setInput(e.target.value)} disabled={busy}/>
      <button disabled={!input.trim()||busy}>Ask</button>
    </form>
    {provider && <label><input type="checkbox" checked={ai} onChange={e=>setAI(e.target.checked)}/> Send questions to {provider} for exercise suggestions</label>}
  </div>;
}
