"use client";
import {ChessLoader} from "../ChessLoader";
import { FormEvent, useRef, useState } from "react";
import { api, streamCoach } from "../../api/client";
import type { components } from "../../api/schema";
import { mockedDomains } from "../../mocks/config";

type PositionAnalysis = components["schemas"]["PositionAnalysis"];

type CoachMessage = {
  role: "user" | "coach";
  answer: string;
  references: string[];
  insufficient: boolean;
  isStreaming?: boolean;
};

function referenceToPly(reference: string, positions: PositionAnalysis[]): number | null {
  const asPly = Number(reference);
  if (Number.isInteger(asPly) && asPly > 0) return asPly;
  const byId = positions.find((item) => item.id === reference);
  return byId ? byId.ply : null;
}

export function CoachPanel({
  gameId,
  positions = [],
  onSelectPly,
}: {
  gameId: string;
  positions?: PositionAnalysis[];
  onSelectPly: (ply: number) => void;
}) {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const pending = useRef(false);
  const [lastQuestion, setLastQuestion] = useState("");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void ask(question.trim(), false);
  }

  async function ask(message:string, retry:boolean) {
    if (!message || pending.current) return;
    pending.current=true;
    setSending(true);
    setError("");
    setLastQuestion(message);
    if (!retry) {
      setMessages(prev=>[...prev,{role:"user",answer:message,references:[],insufficient:false}]);
      setQuestion("");
    }
    setMessages(prev=>[...prev,{role:"coach",answer:"",references:[],insufficient:false,isStreaming:true}]);
    try {
      const reply = mockedDomains.includes("coach")
        ? await api<{answer:string;references?:string[];insufficient_evidence:boolean}>("/api/v1/coach/chat",{
            method:"POST",body:JSON.stringify({game_id:gameId,message,stream:false}),
          })
        : await streamCoach(gameId,message,answer=>{
            setMessages(prev=>prev.map(m=>m.isStreaming ? {...m,answer} : m));
          });
      setMessages(prev=>prev.map(m=>m.isStreaming ? {
        role:"coach",answer:reply.answer,references:reply.references??[],insufficient:!!reply.insufficient_evidence,
      } : m));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Coach could not answer.");
      setMessages(prev=>prev.filter(m=>!m.isStreaming));
    } finally {
      pending.current=false;
      setSending(false);
    }
  }

  return (
    <section
      className="rounded-card border border-line bg-card p-4"
      data-testid="coach-panel"
      aria-label="Coach chat"
    >
      <h2 className="text-lg font-semibold text-primary">Coach</h2>
      <p className="mt-1 text-sm text-muted">Ask about the game report here. For a fresh Stockfish check and an AI exercise, use the <a className="text-move-best underline" href="#move-coach">move coach</a>.</p>

      <form className="mt-3 flex flex-wrap gap-2" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor="coach-question">
          Coach question
        </label>
        <input
          id="coach-question"
          name="question"
          className="min-w-0 flex-1 rounded-control border border-line px-3 py-2 text-sm text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
          placeholder="Why was g4 a mistake?"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          autoComplete="off"
          disabled={sending}
        />
        <button
          type="submit"
          className="rounded-control bg-accent px-4 py-2 text-sm font-semibold text-accent-text hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
          data-testid="coach-ask"
          disabled={sending || question.trim().length === 0}
        >
          {sending ? "Asking…" : "Ask"}
        </button>
      </form>
      {sending && <ChessLoader label="Asking your coach…"/>}

      {error && (
        <p role="alert" className="mt-2 text-sm text-error" data-testid="coach-error">
          {error}{" "}
          <button type="button" className="font-semibold underline" disabled={sending}
            onClick={()=>void ask(lastQuestion,true)}>Retry</button>
        </p>
      )}

      <div className="mt-4 grid gap-3" data-testid="coach-thread" aria-live="polite">
        {messages.length === 0 && (
          <p className="text-sm text-muted" data-testid="coach-empty">
            No questions yet. Try asking why a move was weak in this game.
          </p>
        )}
        {messages.map((message, index) => (
          <article
            key={`${message.role}-${index}`}
            className={`rounded-control border p-3 text-sm ${
              message.role === "user"
                ? "border-move-best/40 bg-accent/10 text-move-best"
                : message.insufficient
                ? "border-warning/40 bg-warning/10 text-warning"
                : "border-line bg-raised text-primary"
            }${message.isStreaming ? " animate-pulse" : ""}`}
            data-testid={message.role === "user" ? "coach-question-item" : message.insufficient ? "coach-insufficient" : "coach-answer"}
          >
            <p className="text-xs font-semibold uppercase tracking-wide opacity-80">
              {message.role === "user" ? "You" : "Coach"}
            </p>
            <p className="mt-1 whitespace-pre-wrap">{message.answer}</p>
            {message.references.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {message.references.map((reference) => {
                  const ply = referenceToPly(reference, positions);
                  if (ply == null) return null;
                  return (
                    <button
                      key={reference}
                      type="button"
                      className="rounded border border-move-best/40 bg-card px-2 py-1 text-xs font-medium text-move-best hover:bg-accent/15 focus-visible:outline-2 focus-visible:outline-accent"
                      data-testid={`coach-reference-${ply}`}
                      onClick={() => onSelectPly(ply)}
                    >
                      Jump to ply {ply}
                    </button>
                  );
                })}
              </div>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}