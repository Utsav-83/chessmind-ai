"use client";
import { FormEvent, useRef, useState } from "react";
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
      className="rounded-card border border-line bg-card p-4"
      data-testid="coach-panel"
      aria-label="Coach chat"
    >
      <h2 className="text-lg font-semibold text-primary">Coach</h2>
      <p className="mt-1 text-sm text-muted">Ask about the selected game. Answers stay inside the verified analysis packet.</p>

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

      {error && (
        <p role="alert" className="mt-2 text-sm text-error" data-testid="coach-error">
          {error}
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