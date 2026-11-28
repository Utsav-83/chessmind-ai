"use client";
import { Chess } from "chess.js";
import type { components } from "../../api/schema";
import { winProbability } from "../../lib/win-probability";

type Job = components["schemas"]["Job"];
type PositionAnalysis = components["schemas"]["PositionAnalysis"];

const LABEL_META: Record<string, { text: string; icon: string; className: string }> = {
  best: { text: "Best", icon: "★", className: "bg-emerald-100 text-emerald-900 border-emerald-300" },
  good: { text: "Good", icon: "✓", className: "bg-sky-100 text-sky-900 border-sky-300" },
  inaccuracy: { text: "Inaccuracy", icon: "!", className: "bg-amber-100 text-amber-900 border-amber-300" },
  mistake: { text: "Mistake", icon: "!!", className: "bg-orange-100 text-orange-900 border-orange-300" },
  blunder: { text: "Blunder", icon: "✗", className: "bg-red-100 text-red-900 border-red-300" },
};

const LABEL_ORDER: string[] = ["blunder", "mistake", "inaccuracy", "good"];
const LABEL_RANK: Record<string, number> = { blunder: 0, mistake: 1, inaccuracy: 2, good: 3 };

export function LabelBadge({ label }: { label: string }) {
  const meta = LABEL_META[label] ?? { text: label, icon: "•", className: "bg-slate-100 text-slate-800 border-slate-300" };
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

function accuracyEstimate(meanLoss: number): string {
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
    if (position.ply % 2 === 1) {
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
  const sentence = gameSentence(positions);
  const selected =
    positions.find((item) => item.ply === selectedPly) ??
    positions.find((item) => item.is_critical) ??
    positions[0];
  const criticals = positions.filter((item) => item.is_critical && item.ply > 0);
  const whiteWinChance = selected ? Math.round(winProbability(selected.eval_after)) : null;

  return (
    <section className="mt-8 grid gap-6" aria-label="Analysis report" data-testid="analysis-report">
      <div className="rounded-xl border border-slate-200 bg-white p-4" data-testid="game-summary">
        <h3 className="text-sm font-semibold text-slate-700">Game summary</h3>
        <p className="mt-2 text-sm text-slate-700">{sentence}</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4" data-testid="summary-card">
          <h3 className="text-sm font-semibold text-slate-700">Summary</h3>
          <ul className="mt-2 flex flex-wrap gap-2">
            {Object.entries(summary.counts).map(([label, count]) => (
              <li key={label} className="flex items-center gap-1 text-sm text-slate-700">
                <LabelBadge label={label} />
                <span>{count}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-1">
            {summary.whiteCount > 0 && (
              <p className="text-sm text-slate-600">
                White gave away {summary.meanLossWhite}% win chance per move on average{" "}
                <span title="This app's own estimate; it will not match other sites." className="underline underline-offset-4">
                  Accuracy (estimate): {accuracyEstimate(summary.meanLossWhite)}
                </span>
              </p>
            )}
            {summary.blackCount > 0 && (
              <p className="text-sm text-slate-600">
                Black gave away {summary.meanLossBlack}% win chance per move on average{" "}
                <span title="This app's own estimate; it will not match other sites." className="underline underline-offset-4">
                  Accuracy (estimate): {accuracyEstimate(summary.meanLossBlack)}
                </span>
              </p>
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-700">Engine evidence</h3>
          {selected ? (
            <dl className="mt-2 grid gap-1 text-sm text-slate-700" data-testid="engine-evidence">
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
            <p className="mt-2 text-sm text-slate-600">No position selected.</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold text-slate-700">Critical moments</h3>
        {criticals.length === 0 ? (
          <p className="mt-2 text-sm text-slate-600">No critical moments in this report.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2 flex-col md:flex-row">
            {criticals.map((item) => {
              const { move, side } = moveOfPly(item.ply);
              const loss = item.eval_loss ?? 0;
              return (
                <li key={item.id} className="rounded border border-slate-200 bg-white p-3 flex flex-col gap-1">
                  <p className="text-sm text-slate-700">
                    Move {move} · {side} played {sanFromUci(item.fen, item.played_move)} —{" "}
                    <span className="font-semibold">{LABEL_META[item.label].text}</span>
                  </p>
                  {item.best_move ? (
                    <p className="text-sm text-slate-600">
                      Best was {sanFromUci(item.fen, item.best_move)} · cost about {Math.round(loss)}% win chance
                    </p>
                  ) : null}
                  <button
                    type="button"
                    className="mt-2 rounded border border-slate-300 bg-white px-3 py-1 text-sm text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700"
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

      <div className="rounded-xl border border-slate-200 bg-white p-4" data-testid="engine-footer">
        <p className="text-sm text-slate-700">
          Analysed with {job?.engine_name ?? "Stockfish"} at depth {job?.depth ?? 16}
          {whiteWinChance != null ? ` · After this move, White has about ${whiteWinChance}% chance to win` : ""}
        </p>
        {whiteWinChance != null && selected ? (
          <div className="mt-2 flex items-center gap-2">
            <div className="w-24 h-2 rounded-full border border-slate-200 overflow-hidden flex">
              <div className="h-full bg-blue-600" data-testid="wp-bar-white" style={{ width: `${Math.max(whiteWinChance, 0)}%` }}></div>
              <div className="h-full bg-rose-600" data-testid="wp-bar-black" style={{ width: `${Math.max(100 - whiteWinChance, 0)}%` }}></div>
            </div>
            <p className="text-xs text-slate-600">White {whiteWinChance}% · Black {100 - whiteWinChance}%</p>
          </div>
        ) : null}
        <details className="mt-2 text-xs">
          <summary className="cursor-pointer underline underline-offset-4">Technical details</summary>
          <pre className="mt-1 break-all text-slate-600">{JSON.stringify(job?.settings_json ?? {}, null, 2)}</pre>
          <p className="mt-1 text-slate-500">
            Classification thresholds (D4, win-probability points lost): best &lt; 1, good &lt; 5, inaccuracy &lt; 10, mistake &lt; 20, blunder &ge; 20.
          </p>
        </details>
      </div>
    </section>
  );
}
