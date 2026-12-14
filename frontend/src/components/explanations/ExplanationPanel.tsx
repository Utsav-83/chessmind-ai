"use client";
import {ChessLoader} from "../ChessLoader";
import { useCallback, useEffect, useState } from "react";
import type { components } from "../../api/schema";
import { ApiError, api } from "../../api/client";

type Explanation = components["schemas"]["Explanation"];
type PositionAnalysis = components["schemas"]["PositionAnalysis"];

const STATUS_META: Record<string, { text: string; className: string }> = {
  valid: { text: "valid", className: "bg-success/10 text-success border-success/40" },
  regenerated: { text: "regenerated", className: "bg-move-good/10 text-move-good border-move-good/40" },
  fallback: { text: "fallback", className: "bg-warning/10 text-warning border-warning/40" },
  failed: { text: "failed", className: "bg-error/10 text-error border-error/40" },
};

function StatusBadge({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { text: status, className: "bg-raised text-primary border-line" };
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-xs font-medium ${meta.className}`}
      data-testid={`explanation-status-${status}`}
    >
      {meta.text}
    </span>
  );
}

function plyOf(explanation: Explanation): number {
  const facts = explanation.explanation_json.engine_facts as { ply?: number } | undefined;
  if (typeof facts?.ply === "number") return facts.ply;
  return Number(explanation.position_analysis_id.slice(-12));
}

function buildPlainLanguageExplanation(facts: Record<string, unknown>, coaching: Record<string, unknown>): string {
  const played = String(facts.played_move ?? "?");
  const best = String(facts.best_move ?? "?");
  const evalBefore = String(facts.eval_before ?? "?");
  const evalAfter = String(facts.eval_after ?? "?");
  const loss = typeof facts.eval_loss === "number" ? facts.eval_loss : 0;
  const label = String(facts.label ?? "");
  const pv = Array.isArray(facts.pv) ? facts.pv.join(" ") : "";
  
  const reasonWeak = String(coaching.reason_played_move_is_weak ?? "");
  const bestIdea = String(coaching.best_move_idea ?? "");
  const concept = String(coaching.concept ?? "");
  
  const lines: string[] = [];
  lines.push(`**What was played:** ${played} (${label})`);
  
  if (reasonWeak) {
    lines.push(`**Why it was a mistake:** ${reasonWeak}`);
  } else if (loss > 0) {
    lines.push(`**Why it was a mistake:** ${played} loses about ${Math.round(loss)} centipawns (${evalBefore} → ${evalAfter}).`);
  }
  
  lines.push(`**What to play instead:** ${best}${pv ? ` — continuing ${pv}` : ""}`);
  if (bestIdea) lines.push(`  ${bestIdea}`);
  
  if (concept) {
    lines.push(`**What to learn:** This is a ${concept.replace("_", " ")} moment.`);
  }
  
  return lines.join("\n\n");
}

export function ExplanationPanel({
  gameId,
  positions,
  selectedPly,
  onSelectPly,
}: {
  gameId: string;
  positions: PositionAnalysis[];
  selectedPly: number;
  onSelectPly: (ply: number) => void;
}) {
  const [items, setItems] = useState<Explanation[]>([]);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState(false);
  const [generating, setGenerating] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const page = await api<{ items: Explanation[] }>(`/api/v1/games/${gameId}/explanations`);
      setItems(page.items);
      setError("");
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Explanations could not be loaded.");
      setItems([]);
    }
  }, [gameId]);

  useEffect(() => {
    void load();
  }, [load]);

  const selectedPosition = positions.find((item) => item.ply === selectedPly);
  const selected =
    items.find((item) => plyOf(item) === selectedPly) ??
    items.find((item) => item.position_analysis_id === selectedPosition?.id) ??
    items[0];
  const selectedFacts = (selected?.explanation_json.engine_facts ?? {}) as Record<string, unknown>;
  const coaching = (selected?.explanation_json.coaching ?? {}) as Record<string, unknown>;
  const isTemplate = coaching.is_template === true || selected?.validation_status === "fallback";

  async function retry() {
    if (!selected) return;
    setRetrying(true);
    try {
      const next = await api<Explanation>(`/api/v1/explanations/${selected.id}/retry`, { method: "POST" });
      setItems((prev) => prev.map((item) => (item.id === next.id ? next : item)));
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Retry failed.");
    } finally {
      setRetrying(false);
    }
  }

  async function generateForPly(ply: number) {
    const position = positions.find((p) => p.ply === ply);
    if (!position) return;
    setGenerating(String(ply));
    try {
      await api(`/api/v1/games/${gameId}/explanations`, {
        method: "POST",
        body: JSON.stringify({ position_analysis_id: position.id }),
      });
      await load();
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Could not start explanation.");
    } finally {
      setGenerating(null);
    }
  }

  const criticalWithButtons = positions
    .filter((p) => p.is_critical && p.played_move != null)
    .map((p) => ({
      ply: p.ply,
      move: p.played_move!,
      label: p.label,
      hasExplanation: items.some((item) => plyOf(item) === p.ply),
      isGenerating: generating === String(p.ply),
    }));

  return (
    <section
      className="rounded-card border border-line bg-card p-4"
      data-testid="explanation-panel"
      aria-label="Explanations"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-primary">Explanations</h2>
        {selected && <StatusBadge status={selected.validation_status} />}
      </div>

      <p className="mt-2 text-sm text-muted">Select a move, then <a className="text-move-best underline" href="#move-coach">explain it with NVIDIA and Stockfish</a>.</p>
      {(generating || retrying) && <ChessLoader label="Preparing your explanation…"/>}
      {error && (
        <p role="alert" className="mt-2 text-sm text-error" data-testid="explanation-error">
          {error}
        </p>
      )}

      {criticalWithButtons.length > 0 && (
        <div className="mt-3">
          <h3 className="text-sm font-semibold text-muted">Critical moments</h3>
          <ul className="mt-2 flex flex-wrap gap-2" aria-label="Critical moment actions">
            {criticalWithButtons.map(({ ply, move, label, hasExplanation, isGenerating }) => (
              <li key={ply}>
                <button
                  type="button"
                  className={`rounded border px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-accent ${
                    hasExplanation
                      ? "border-success/40 bg-success/10 text-success"
                      : "border-line bg-card text-muted hover:bg-raised"
                  }`}
                  data-testid={`explain-ply-${ply}`}
                  onClick={() => {
                    onSelectPly(ply);
                    if (!hasExplanation) void generateForPly(ply);
                  }}
                  disabled={isGenerating}
                >
                  {isGenerating ? "Generating…" : hasExplanation ? "View" : "Explain"}
                  {` ply ${ply} (${move}, ${label})`}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <ul className="mt-3 flex flex-wrap gap-2" aria-label="Explanation statuses">
        {items.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className={`rounded border px-2 py-1 text-sm focus-visible:outline-2 focus-visible:outline-accent ${
                selected?.id === item.id
                  ? "border-move-best/40 bg-accent/10 text-move-best"
                  : "border-line bg-card text-muted hover:bg-raised"
              }`}
              data-testid={`explanation-item-${item.validation_status}`}
              onClick={() => onSelectPly(plyOf(item))}
            >
              Ply {plyOf(item)} · {item.validation_status}
            </button>
          </li>
        ))}
        {items.length === 0 && !error && (
          <li className="text-sm text-muted" data-testid="explanation-empty">
            Run analysis to generate explanations for this game.
          </li>
        )}
      </ul>

      {selected && (
        <div className="mt-4 grid gap-4 md:grid-cols-3" data-testid="explanation-detail">
          <div className="rounded-control border border-line bg-raised p-3">
            <h3 className="text-sm font-semibold text-muted">Engine facts</h3>
            <dl className="mt-2 grid gap-1 text-sm text-muted" data-testid="explanation-engine-facts">
              <div className="flex justify-between gap-2"><dt>Ply</dt><dd>{String(selectedFacts.ply ?? "—")}</dd></div>
              <div className="flex justify-between gap-2"><dt>Played</dt><dd>{String(selectedFacts.played_move ?? "—")}</dd></div>
              <div className="flex justify-between gap-2"><dt>Best</dt><dd>{String(selectedFacts.best_move ?? "—")}</dd></div>
              <div className="flex justify-between gap-2"><dt>Eval before</dt><dd>{String(selectedFacts.eval_before ?? "—")}</dd></div>
              <div className="flex justify-between gap-2"><dt>Eval after</dt><dd>{String(selectedFacts.eval_after ?? "—")}</dd></div>
              <div className="flex justify-between gap-2"><dt>PV</dt><dd>{Array.isArray(selectedFacts.pv) ? (selectedFacts.pv as string[]).join(" ") : "—"}</dd></div>
            </dl>
          </div>

          <div className="rounded-control border border-line bg-raised p-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-muted">Coaching interpretation</h3>
              {isTemplate && (
                <span
                  className="rounded border border-warning/40 bg-warning/10 px-1.5 py-0.5 text-xs font-medium text-warning"
                  data-testid="fallback-template-mark"
                >
                  Template
                </span>
              )}
            </div>
            <div className="mt-2 text-sm text-muted" data-testid="explanation-coaching">
              {selected.validation_status === "failed" ? (
                <div className="grid gap-2">
                  <p role="alert" className="text-error">
                    {String(coaching.summary ?? "Explanation failed.")}
                  </p>
                  <p className="text-xs text-muted">{String(coaching.error ?? "")}</p>
                  <button
                    type="button"
                    className="justify-self-start rounded border border-error/40 bg-card px-3 py-1 text-sm text-error hover:bg-error/10 focus-visible:outline-2 focus-visible:outline-red-700"
                    data-testid="retry-explanation"
                    disabled={retrying}
                    onClick={() => void retry()}
                  >
                    {retrying ? "Retrying…" : "Retry"}
                  </button>
                </div>
              ) : (
                <div className="grid gap-2">
                  <p data-testid="explanation-summary">{String(coaching.summary ?? "")}</p>
                  {coaching.reason_played_move_is_weak != null && (
                    <p className="text-muted">{String(coaching.reason_played_move_is_weak)}</p>
                  )}
                  {coaching.best_move_idea != null && (
                    <p className="text-muted">{String(coaching.best_move_idea)}</p>
                  )}
                  {coaching.caveats != null && (
                    <p className="text-xs text-muted" data-testid="explanation-caveats">
                      {String(coaching.caveats)}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="rounded-control border border-line bg-raised p-3">
            <h3 className="text-sm font-semibold text-muted">Plain-language explanation</h3>
            <div className="mt-2 whitespace-pre-wrap text-sm text-muted" data-testid="explanation-plain">
              {buildPlainLanguageExplanation(selectedFacts, coaching)}
            </div>
          </div>

          <div className="rounded-control border border-line bg-raised p-3">
            <h3 className="text-sm font-semibold text-muted">Engine evidence</h3>
            <dl className="mt-2 grid gap-1 text-sm text-muted" data-testid="explanation-evidence">
              <div className="flex justify-between gap-2"><dt>Model</dt><dd>{selected.model_name}</dd></div>
              <div className="flex justify-between gap-2"><dt>Prompt</dt><dd>{selected.prompt_version}</dd></div>
              <div className="flex justify-between gap-2"><dt>Position</dt><dd className="truncate" title={selected.position_analysis_id}>{selected.position_analysis_id.slice(0, 8)}…</dd></div>
              <div className="flex justify-between gap-2"><dt>Label</dt><dd>{String(selectedFacts.label ?? "—")}</dd></div>
              <div className="flex justify-between gap-2"><dt>Loss</dt><dd>{String(selectedFacts.eval_loss ?? "—")}</dd></div>
            </dl>
            <p className="mt-2 text-xs text-muted" data-testid="explanation-trace">
              Trace: ply {plyOf(selected)} · {selected.model_name} · {selected.prompt_version} · {selected.validation_status}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
