"use client";
import { FormEvent, useState } from "react";
import { ApiError, api } from "../../api/client";
import type { components } from "../../api/schema";

type PositionAnalysis = components["schemas"]["PositionAnalysis"];

type CoachMessage = {
  role: "user" | "coach";
  answer: string;
  references: string[];
  insufficient: boolean;
};

const INSUFFICIENT_PREFIX = "Insufficient evidence:";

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

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const message = question.trim();
    if (!message || sending) return;
    setSending(true);
    setError("");
    setMessages((prev) => [...prev, { role: "user", answer: message, references: [], insufficient: false }]);
    setQuestion("");
    try {
      const reply = await api<{ answer: string; insufficient_evidence: boolean; references?: string[] }>(`/api/v1/coach/chat`, {
        method: "POST",
        body: JSON.stringify({ game_id: gameId, message }),
      });
      const references = reply.references ?? [];
      const insufficient = reply.insufficient_evidence || reply.answer.startsWith(INSUFFICIENT_PREFIX);
      setMessages((prev) => [...prev, { role: "coach", answer: reply.answer, references, insufficient }]);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Coach could not answer.");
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
            }`}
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
