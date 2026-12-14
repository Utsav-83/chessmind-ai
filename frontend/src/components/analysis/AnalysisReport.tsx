"use client";
import { Chess } from "chess.js";
import type { components } from "../../api/schema";
import { winProbability } from "../../lib/win-probability";

type Job = components["schemas"]["Job"];
type PositionAnalysis = components["schemas"]["PositionAnalysis"];

const LABEL_META: Record<string, { text: string; icon: string; className: string }> = {
  best: { text: "Best", icon: "★", className: "bg-success/10 text-success border-success/40" },
  good: { text: "Good", icon: "✓", className: "bg-move-good/10 text-move-good border-move-good/40" },
  inaccuracy: { text: "Inaccuracy", icon: "?!", className: "bg-warning/10 text-warning border-warning/40" },
  mistake: { text: "Mistake", icon: "?", className: "bg-move-mistake/10 text-move-mistake border-move-mistake/40" },
  blunder: { text: "Blunder", icon: "??", className: "bg-error/10 text-error border-error/40" },
};

const LABEL_ORDER: string[] = ["blunder", "mistake", "inaccuracy", "good"];
const LABEL_RANK: Record<string, number> = { blunder: 0, mistake: 1, inaccuracy: 2, good: 3 };

export function LabelBadge({ label }: { label: string }) {
  const meta = LABEL_META[label] ?? { text: label, icon: "•", className: "bg-raised text-primary border-line" };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium ${meta.className}`}
      data-testid={`label-${label}`}
    >
      <span aria-hidden="true">{meta.icon}</span>
      <span>{meta.text}</span>
    </span>
  );
}

export function moveOfPly(ply: number): { move: number; side: "White" | "Black" } {
  return { move: Math.ceil(ply / 2), side: ply % 2 === 1 ? "White" : "Black" };
}

/** Convert a UCI move (from the position before the move, i.e. fen) to SAN. */
export function sanFromUci(fen: string, uci: string | null | undefined): string {
  if (!uci) return "—";
  try {
    const chess = new Chess(fen);
    const promotion = uci.length === 5 ? (uci[4] as "q" | "r" | "b" | "n") : undefined;
    const move = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion });
    return move ? move.san : uci;
  } catch {
    return uci;
  }
}

function formatEval(value: components["schemas"]["Evaluation"]): string {
  if (typeof value.mate_in === "number") return value.mate_in > 0 ? `M${value.mate_in}` : `-M${Math.abs(value.mate_in)}`;
  return `${((value.cp ?? 0) / 100).toFixed(2)}`;
}

export function accuracyEstimate(meanLoss: number): string {
  if (!Number.isFinite(meanLoss)) return "—";
  let accuracy = 103.1668 * Math.exp(-0.04354 * meanLoss) - 3.1669;
  accuracy = Math.min(100, Math.max(0, accuracy));
  return accuracy.toFixed(0) + "%";
}

/** Summarises a report, excluding ply 0 (no played move) from counts and loss. */
export function summarise(positions: PositionAnalysis[]) {
  const moves = positions.filter((p) => p.ply > 0 && p.played_move);
  const counts: Record<string, number> = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  let whiteLoss = 0;
  let whiteCount = 0;
  let blackLoss = 0;
  let blackCount = 0;
  for (const position of moves) {
    counts[position.label] = (counts[position.label] ?? 0) + 1;
    const loss = position.eval_loss ?? 0;
    if (position.fen?.split(" ")[1] ? position.fen.split(" ")[1]==="w" : position.ply % 2 === 1) {
      whiteLoss += loss;
      whiteCount += 1;
    } else {
      blackLoss += loss;
      blackCount += 1;
    }
  }
  return {
    counts,
    meanLossWhite: whiteCount ? Number((whiteLoss / whiteCount).toFixed(1)) : 0,
    meanLossBlack: blackCount ? Number((blackLoss / blackCount).toFixed(1)) : 0,
    whiteCount,
    blackCount,
  };
}

export function gameSentence(positions: PositionAnalysis[]): string {
  const moves = positions.filter((p) => p.ply > 0 && p.played_move);
  const bySide: Record<string, PositionAnalysis[]> = { White: [], Black: [] };
  for (const position of moves) {
    bySide[position.ply % 2 === 1 ? "White" : "Black"].push(position);
  }
  const parts: { rank: number; firstMove: number; text: string }[] = [];
  for (const side of ["White", "Black"]) {
    for (const label of LABEL_ORDER) {
      const items = bySide[side].filter((position) => position.label === label);
      if (items.length === 0) continue;
      const count = items.length;
      const labelText = LABEL_META[label].text.toLowerCase();
      const moveNumbers = items.map((position) => moveOfPly(position.ply).move);
      const first = Math.min(...moveNumbers);
      const last = Math.max(...moveNumbers);
      const range = count > 1 ? ` between moves ${first} and ${last}` : "";
      parts.push({
        rank: LABEL_RANK[label] ?? 99,
        firstMove: first,
        text: `${side} made ${count} ${labelText}${count !== 1 ? "s" : ""}${range}`,
      });
    }
  }
  parts.sort((a, b) => a.rank - b.rank || a.firstMove - b.firstMove);
  if (parts.length === 0) return "No blunders, mistakes, inaccuracies or good moves in this game.";
  return parts.map((part) => part.text).join("; ") + ".";
}

export function AnalysisReport({
  positions,
  job,
  selectedPly,
  onSelectPly,
}: {
  positions: PositionAnalysis[];
  job: Job | null;
  selectedPly: number;
  onSelectPly: (ply: number) => void;
}) {
  const summary = summarise(positions);
  const sentence = ["White","Black"].map(side=>{
    const rows=positions.filter(p=>p.played_move&&p.fen.split(" ")[1]===(side==="White"?"w":"b"));
    return side+" · "+["blunder","mistake","inaccuracy"].map(label=>{
      const n=rows.filter(p=>p.label===label).length;
      return n+" "+(n===1?label:label==="inaccuracy"?"inaccuracies":label+"s");
    }).join(", ");
  });
  const selected =
    positions.find((item) => item.ply === selectedPly) ??
    positions.find((item) => item.is_critical) ??
    positions[0];
  const criticals = positions.filter((item) => item.is_critical && item.ply > 0);
  const whiteWinChance = selected ? Math.round(winProbability(selected.eval_after)) : null;

  return (
    <section className="mt-8 grid gap-6" aria-label="Analysis report" data-testid="analysis-report">
      <div className="rounded-card border border-line bg-card p-4" data-testid="game-summary">
        <h3 className="text-sm font-semibold text-muted">Game summary</h3>
        {sentence.map(line=><p key={line} className="mt-2 text-sm">{line}</p>)}
        <p className="mt-2 text-xs text-muted">Stockfish estimates, measured in win-chance points lost. Inaccuracy ≥5 · Mistake ≥10 · Blunder ≥20. Accuracy is ChessMind’s estimate.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-card border border-line bg-card p-4" data-testid="summary-card">
          <h3 className="text-sm font-semibold text-muted">Summary</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {Object.entries(summary.counts).map(([label, count]) => (
              <li key={label} className="flex items-center gap-1 text-sm text-muted">
                <LabelBadge label={label} />
                <span>{count}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-1">
            {summary.whiteCount > 0 && (
              <p className="text-sm text-muted">
                White gave away {summary.meanLossWhite} win-chance points per move on average{" "}
                <span title="This app's own estimate; it will not match other sites." className="underline underline-offset-4">
                  Accuracy (estimate): {accuracyEstimate(summary.meanLossWhite)}
                </span>
              </p>
            )}
            {summary.blackCount > 0 && (
              <p className="text-sm text-muted">
                Black gave away {summary.meanLossBlack} win-chance points per move on average{" "}
                <span title="This app's own estimate; it will not match other sites." className="underline underline-offset-4">
                  Accuracy (estimate): {accuracyEstimate(summary.meanLossBlack)}
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="rounded-card border border-line bg-card p-4">
          <h3 className="text-sm font-semibold text-muted">Engine evidence</h3>
          {selected ? (
            <dl className="mt-2 grid gap-1 text-sm text-muted" data-testid="engine-evidence">
              <div className="flex justify-between gap-3"><dt>Ply</dt><dd data-testid="evidence-ply">{selected.ply}</dd></div>
              <div className="flex justify-between gap-3"><dt>Played</dt><dd data-testid="evidence-played">{sanFromUci(selected.fen, selected.played_move)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Best</dt><dd data-testid="evidence-best">{sanFromUci(selected.fen, selected.best_move)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Eval before</dt><dd>{formatEval(selected.eval_before)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Eval after</dt><dd>{formatEval(selected.eval_after)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Eval loss</dt><dd>{(selected.eval_loss ?? 0).toFixed(1)}%</dd></div>
              <div className="flex justify-between gap-3"><dt>PV (SAN)</dt><dd data-testid="evidence-pv">{(selected.pv ?? []).join(" ")}</dd></div>
              <div className="flex justify-between gap-3"><dt>Label</dt><dd><LabelBadge label={selected.label} /></dd></div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted">No position selected.</p>
          )}
        </div>
      </div>

      <div className="rounded-card border border-line bg-card p-4">
        <h3 className="text-sm font-semibold text-muted">Critical moments</h3>
        {criticals.length === 0 ? (
          <p className="mt-2 text-sm text-muted">No critical moments in this report.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2 flex-col md:flex-row">
            {criticals.map((item) => {
              const parts=item.fen.split(" ");
              const move=parts[5],side=parts[1]==="b"?"Black":"White";
              const loss = item.eval_loss ?? 0;
              return (
                <li key={item.id} className="rounded border border-line bg-card p-3 flex flex-col gap-1">
                  <p className="text-sm text-muted">
                    Move {move} · {side} played {sanFromUci(item.fen, item.played_move)} —{" "}
                    <span className="font-semibold">{LABEL_META[item.label].text}</span>
                  </p>
                  {item.best_move ? (
                    <p className="text-sm text-muted">
                      Best was {sanFromUci(item.fen, item.best_move)} · cost about {Math.round(loss)}% win chance
                    </p>
                  ) : null}
                  <button
                    type="button"
                    className="mt-2 rounded border border-line bg-card px-3 py-1 text-sm text-muted hover:bg-raised focus-visible:outline-2 focus-visible:outline-accent"
                    data-testid={`critical-ply-${item.ply}`}
                    onClick={() => onSelectPly(item.ply)}
                  >
                    Show on board
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="rounded-card border border-line bg-card p-4" data-testid="engine-footer">
        <p className="text-sm text-muted">
          Analysed with {job?.engine_name ?? "local Stockfish · up to depth 16 or 45,000 nodes per position"} · depth {selected?.depth??job?.depth??"—"} for this move
          {whiteWinChance != null ? ` · After this move, White has about ${whiteWinChance}% chance to win` : ""}
        </p>
        {whiteWinChance != null && selected ? (
          <div className="mt-2 flex items-center gap-2">
            <div className="w-24 h-2 rounded-full border border-line overflow-hidden flex">
              <div className="h-full bg-white" data-testid="wp-bar-white" style={{ width: `${Math.max(whiteWinChance, 0)}%` }}></div>
              <div className="h-full bg-slate-900" data-testid="wp-bar-black" style={{ width: `${Math.max(100 - whiteWinChance, 0)}%` }}></div>
            </div>
            <p className="text-xs text-muted">White {whiteWinChance}% · Black {100 - whiteWinChance}%</p>
          </div>
        ) : null}
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer underline underline-offset-4">Technical details</summary>
          <pre className="mt-1 break-all text-muted">{JSON.stringify(job?.settings_json ?? {}, null, 2)}</pre>
          <p className="mt-1 text-muted">
            Classification thresholds (D4, win-probability points lost): best &lt; 1, good &lt; 5, inaccuracy &lt; 10, mistake &lt; 20, blunder &ge; 20.
          </p>
        </details>
      </div>
    </section>
  );
}
