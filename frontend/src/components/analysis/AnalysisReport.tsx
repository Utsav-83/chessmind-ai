"use client";
import type { components } from "../../api/schema";
import { winProbability } from "../../lib/win-probability";

type Job = components["schemas"]["Job"];
type PositionAnalysis = components["schemas"]["PositionAnalysis"];

const LABEL_META: Record<string, { text: string; icon: string; className: string }> = {
  best: { text: "best", icon: "★", className: "bg-emerald-100 text-emerald-900 border-emerald-300" },
  good: { text: "good", icon: "✓", className: "bg-sky-100 text-sky-900 border-sky-300" },
  inaccuracy: { text: "inaccuracy", icon: "!", className: "bg-amber-100 text-amber-900 border-amber-300" },
  mistake: { text: "mistake", icon: "!!", className: "bg-orange-100 text-orange-900 border-orange-300" },
  blunder: { text: "blunder", icon: "✗", className: "bg-red-100 text-red-900 border-red-300" },
};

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

export function summarise(positions: PositionAnalysis[]) {
  const counts: Record<string, number> = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  let whiteLoss = 0;
  let whiteCount = 0;
  let blackLoss = 0;
  let blackCount = 0;
  for (const position of positions) {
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
    meanLossWhite: whiteCount ? Number((whiteLoss / whiteCount).toFixed(2)) : 0,
    meanLossBlack: blackCount ? Number((blackLoss / blackCount).toFixed(2)) : 0,
  };
}

function formatEval(value: components["schemas"]["Evaluation"]): string {
  if (typeof value.mate_in === "number") return value.mate_in > 0 ? `M${value.mate_in}` : `-M${Math.abs(value.mate_in)}`;
  return `${((value.cp ?? 0) / 100).toFixed(2)}`;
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
  const selected = positions.find((item) => item.ply === selectedPly) ?? positions.find((item) => item.is_critical) ?? positions[0];
  const criticals = positions.filter((item) => item.is_critical);

  return (
    <section className="mt-8 grid gap-6" aria-label="Analysis report" data-testid="analysis-report">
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
          <p className="mt-3 text-sm text-slate-600">
            Mean loss — White: {summary.meanLossWhite} · Black: {summary.meanLossBlack}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-700">Engine evidence</h3>
          {selected ? (
            <dl className="mt-2 grid gap-1 text-sm text-slate-700" data-testid="engine-evidence">
              <div className="flex justify-between gap-3"><dt>Ply</dt><dd data-testid="evidence-ply">{selected.ply}</dd></div>
              <div className="flex justify-between gap-3"><dt>Played</dt><dd data-testid="evidence-played">{selected.played_move ?? "—"}</dd></div>
              <div className="flex justify-between gap-3"><dt>Best</dt><dd data-testid="evidence-best">{selected.best_move ?? "—"}</dd></div>
              <div className="flex justify-between gap-3"><dt>Eval before</dt><dd>{formatEval(selected.eval_before)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Eval after</dt><dd>{formatEval(selected.eval_after)}</dd></div>
              <div className="flex justify-between gap-3"><dt>Eval loss</dt><dd>{selected.eval_loss ?? "—"}</dd></div>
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
          <ul className="mt-2 flex flex-wrap gap-2">
            {criticals.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="rounded border border-red-300 bg-red-50 px-2 py-1 text-sm text-red-900 hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-red-700"
                  data-testid={`critical-ply-${item.ply}`}
                  onClick={() => onSelectPly(item.ply)}
                >
                  Ply {item.ply}: {item.played_move ?? "?"} ({item.label})
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

            <p className="text-xs text-slate-600" data-testid="engine-footer">
        Engine: {job?.engine_name ?? "MOCK Stockfish fixture"} {job?.engine_version ?? "mock-v1"} · depth{" "}
        {job?.depth ?? 16} · config {JSON.stringify(job?.settings_json ?? { depth: 16, multipv: 1 })}
        {selected ? ` · WP after selected: ${winProbability(selected.eval_after).toFixed(1)}%` : ""}
      </p>
    </section>
  );
}
