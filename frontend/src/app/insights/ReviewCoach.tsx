"use client";
import {ChessLoader} from "../../components/ChessLoader";
import {MessageCircle,ArrowUp} from "lucide-react";
import {useEffect,useRef,useState} from "react";
import {askReview} from "./bulkActions";
import {GameEvidence} from "./StyleReport";

const starters=["What should I practise?","Why do I lose to lower-rated players?",
  "Which opening should I improve?","Do I convert winning positions?","Do I trade too often?"];
type Answer=Exclude<Awaited<ReturnType<typeof askReview>>,{error:string}>;
type Turn={question:string;answer:Answer};
type Props={provider?:string;id:string;username:string;count:number;base:string};

export function ReviewCoach({provider,id,username,count,base}:Props) {
  const [turns,setTurns]=useState<Turn[]>([]);
  const [input,setInput]=useState("");
  const [ai,setAi]=useState(false);
  const [pending,setPending]=useState("");
  const [failed,setFailed]=useState<{question:string;error:string}>();
  const log=useRef<HTMLDivElement>(null);
  const last=turns.at(-1)?.answer;
  useEffect(()=>{
    if(log.current) log.current.scrollTop=log.current.scrollHeight;
  },[turns,pending]);
  async function send(value:string) {
    const question=value.trim();
    if(!question || pending) return;
    setPending(question);
    setFailed(undefined);
    try {
      const answer=await askReview(id,question,last?.context,ai);
      if("error" in answer){setFailed({question,error:answer.error});return;}
      setTurns(t=>[...t.slice(-19),{question,answer}]);
      setInput("");
    } catch {setFailed({question,error:"Connection interrupted. Please try again."});}
    finally {setPending("");}
  }
  return <section className="pi-chat pi-profile" aria-label="Review coach">
    <div className="pi-row">
      <h3><MessageCircle size={19}/> Ask your coach</h3>
      <small>{username} · {count} reviewed {count===1?"game":"games"}</small>
    </div>
    <p>Ask about a pattern or a specific opponent. Try “What about as Black?” to narrow a reply.</p>
    <div className="pi-actions">
      {starters.map(q=><button type="button" key={q} disabled={!!pending} onClick={()=>void send(q)}>{q}</button>)}
    </div>
    <div ref={log} className="pi-dialog" role="log" aria-label="Coaching conversation">
      {turns.map(({question,answer},i)=><article key={i}>
        <div className="pi-question">{question}</div>
        <small>{answer.mode==="ai"?provider+" · AI-assisted":answer.mode==="fallback"?"AI unavailable · Local coach":"Local coach"} · {answer.scope}</small>
        {answer.reason && <small>{answer.reason}</small>}
        <p>{answer.text}</p>
        {answer.advice && <p><strong>Try this. </strong>{answer.advice}</p>}
        {answer.example && <GameEvidence hideLine base={base} item={answer.example}/>}
      </article>)}
      {pending && <ChessLoader label={ai?"Asking "+provider+"…":"Checking your review…"}/>}
    </div>
    {failed && <div role="alert" className="pi-actions">{failed.error}
      <button type="button" onClick={()=>void send(failed.question)}>Retry</button></div>}
    {last && <div className="pi-actions">
      {last.more && <button type="button" disabled={!!pending} onClick={()=>void send("Another example")}>Another example</button>}
      <button type="button" disabled={!!pending} onClick={()=>{setTurns([]);setFailed(undefined);setInput("");}}>Clear chat</button>
    </div>}
    <form className="pi-actions" onSubmit={e=>{e.preventDefault();void send(input);}}>
      <input type="text" value={input} aria-label="Ask your coach" placeholder="Ask about your games…" maxLength={400}
        disabled={!!pending} onChange={e=>setInput(e.target.value)}/>
      <button type="submit" className="pi-primary" disabled={!input.trim()||!!pending}><ArrowUp size={16}/> Ask</button>
    </form>
    <label><input type="checkbox" checked={ai} disabled={!!pending || !provider} onChange={e=>setAi(e.target.checked)}/> Use AI for questions and exercises</label>
    <small>{provider?"Optional · Sends your question and previous topic to "+provider+". Game records stay local.":"Local coach · No AI provider configured."}</small>
  </section>;
}
