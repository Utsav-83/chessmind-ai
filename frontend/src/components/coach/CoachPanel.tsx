"use client";
import { FormEvent, useCallback, useRef, useState } from "react";
import { ApiError, api } from "../../api/client";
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

const INSUFFICIENT_PREFIX = "Insufficient evidence:";

function referenceToPly(reference: string, positions: PositionAnalysis[]): number | null {
  const asPly = Number(reference);
  if (Number.isInteger(asPly) && asPly > 0) return asPly;
  const byId = positions.find((item) => item.id === reference);
  return byId ? byId.ply : null;
}

function buildFakeCoachReply(facts: Record<string, unknown>, question: string): string {
  const played = String(facts.played_move ?? "?");
  const best = String(facts.best_move ?? "?");
  const evalBefore = String(facts.eval_before ?? "?");
  const evalAfter = String(facts.eval_after ?? "?");
  const loss = typeof facts.eval_loss === "number" ? facts.eval_loss : 0;
  const label = String(facts.label ?? "");
  const pv = Array.isArray(facts.pv) ? facts.pv.join(" ") : "";
  const ply = typeof facts.ply === "number" ? facts.ply : 0;

  const lowerQ = question.toLowerCase();
  const isAboutMove = lowerQ.includes("move") || lowerQ.includes("play") || lowerQ.includes("why");
  const isAboutMistake = lowerQ.includes("mistake") || lowerQ.includes("blunder") || lowerQ.includes("weak");
  const isAboutAlternative = lowerQ.includes("instead") || lowerQ.includes("better") || lowerQ.includes("alternative");
  const isAboutLearn = lowerQ.includes("learn") || lowerQ.includes("lesson") || lowerQ.includes("concept");

  const lines: string[] = [];

  if (isAboutMove || isAboutMistake || isAboutAlternative) {
    lines.push(`At ply ${ply}, you played ${played} (${label}). The engine's top choice was ${best}${pv ? `, with the idea ${pv}` : ""}.`);
    if (loss > 0) {
      lines.push(`That move drops the evaluation from ${evalBefore} to ${evalAfter} — a loss of about ${Math.round(loss)} centipawns.`);
    }
  }

  if (isAboutAlternative || (!isAboutMove && !isAboutMistake)) {
    lines.push(`Instead, ${best} keeps the position solid.`);
    if (pv) lines.push(`The main line runs ${pv}.`);
  }

  if (isAboutLearn) {
    if (label.includes("blunder")) {
      lines.push(`The lesson: always check for tactical shots before committing. ${played} allowed a concrete threat that ${best} would have prevented.`);
    } else if (label.includes("inaccuracy")) {
      lines.push(`The lesson: small inaccuracies add up. ${played} wasn't terrible, but ${best} would have kept more tension.`);
    } else {
      lines.push(`The lesson: when in doubt, compare your move with the engine's top line. The difference here is about ${Math.round(loss)} centipawns.`);
    }
  }

  if (!isAboutMove && !isAboutMistake && !isAboutAlternative && !isAboutLearn) {
    lines.push(`Looking at this game, the biggest swing was around ply ${ply} where ${played} (${label}) was played instead of ${best}.`);
    if (loss > 0) lines.push(`That cost about ${Math.round(loss)} centipawns.`);
  }

  return lines.join(" ");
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
  const streamingAnswerRef = useRef<string>("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const message = question.trim();
    if (!message || sending) return;
    setSending(true);
    setError("");
    streamingAnswerRef.current = "";
    setMessages((prev) => [...prev, { role: "user", answer: message, references: [], insufficient: false }]);
    setMessages((prev) => [...prev, { role: "coach", answer: "", references: [], insufficient: false, isStreaming: true }]);
    setQuestion("");
    try {
      const isMockMode = mockedDomains.includes("coach");
      const useStreaming = !isMockMode;

      let replyData: { answer: string; insufficient_evidence: boolean; references?: string[] } | null = null;

      if (useStreaming) {
        streamingAnswerRef.current = "";
        setMessages((prev) => [...prev, { role: "coach", answer: "", references: [], insufficient: false, isStreaming: true }]);

        const response = await fetch(`/api/v1/coach/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ game_id: gameId, message, stream: true }),
        });

        if (!response.ok) {
          throw new Error(`Coach request failed: ${response.status}`);
        }

        const reader = response.body?.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        if (reader) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";
            for (const line of lines) {
              if (line.startsWith("data: ")) {
                try {
                  const data = JSON.parse(line.slice(6));
                  if (data.type === "delta") {
                    streamingAnswerRef.current += data.content;
                    setMessages((prev) => {
                      const next = [...prev];
                      const lastIdx = next.length - 1;
                      if (lastIdx >= 0 && next[lastIdx].role === "coach" && next[lastIdx].isStreaming) {
                        next[lastIdx] = { ...next[lastIdx], answer: streamingAnswerRef.current };
                      }
                      return next;
                    });
                  } else if (data.type === "done") {
                    replyData = data.payload;
                  }
                } catch {
                  // Ignore parse errors
                }
              }
            }
          }
        }
      }

      if (!replyData) {
        // Fallback to non-streaming (or mock mode)
        const fallback = await api<{ answer: string; insufficient_evidence: boolean; references?: string[] }>(`/api/v1/coach/chat`, {
          method: "POST",
          body: JSON.stringify({ game_id: gameId, message, stream: false }),
        });
        replyData = fallback;
      }

      const references = replyData?.references ?? [];
      const insufficient = replyData?.insufficient_evidence ?? false;
      setMessages((prev) => {
        const next = [...prev];
        const lastIdx = next.length - 1;
        if (lastIdx >= 0 && next[lastIdx].role === "coach" && next[lastIdx].isStreaming) {
          next[lastIdx] = {
            role: "coach",
            answer: replyData?.answer ?? "",
            references,
            insufficient,
            isStreaming: false,
          };
        }
        return next;
      });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Coach could not answer.");
      setMessages((prev) => prev.filter((m) => !(m.role === "coach" && m.isStreaming)));
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      className="rounded-xl border border-slate-200 bg-white p-4"
      data-testid="coach-panel"
      aria-label="Coach chat"
    >
      <h2 className="text-lg font-semibold text-slate-800">Coach</h2>
      <p className="mt-1 text-sm text-slate-600">Ask about the selected game. Answers stay inside the verified analysis packet.</p>

      <form className="mt-3 flex flex-wrap gap-2" onSubmit={onSubmit}>
        <label className="sr-only" htmlFor="coach-question">
          Coach question
        </label>
        <input
          id="coach-question"
          name="question"
          className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-blue-700"
          placeholder="Why was g4 a mistake?"
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          autoComplete="off"
          disabled={sending}
        />
        <button
          type="submit"
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-blue-300 disabled:opacity-60"
          data-testid="coach-ask"
          disabled={sending || question.trim().length === 0}
        >
          {sending ? "Asking…" : "Ask"}
        </button>
      </form>

      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700" data-testid="coach-error">
          {error}
        </p>
      )}

      <div className="mt-4 grid gap-3" data-testid="coach-thread" aria-live="polite">
        {messages.length === 0 && (
          <p className="text-sm text-slate-600" data-testid="coach-empty">
            No questions yet. Try asking why a move was weak in this game.
          </p>
        )}
        {messages.map((message, index) => (
          <article
            key={`${message.role}-${index}`}
            className={`rounded-lg border p-3 text-sm ${
              message.role === "user"
                ? "border-blue-200 bg-blue-50 text-blue-950"
                : message.insufficient
                ? "border-amber-300 bg-amber-50 text-amber-950"
                : "border-slate-200 bg-slate-50 text-slate-800"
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
                      className="rounded border border-blue-300 bg-white px-2 py-1 text-xs font-medium text-blue-900 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-blue-700"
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