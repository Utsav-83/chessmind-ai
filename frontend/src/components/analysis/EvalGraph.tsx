"use client";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { components } from "../../api/schema";
import { winProbability } from "../../lib/win-probability";

type PositionAnalysis = components["schemas"]["PositionAnalysis"];

export function EvalGraph({
  positions,
  selectedPly,
  onSelectPly,
}: {
  positions: PositionAnalysis[];
  selectedPly: number;
  onSelectPly: (ply: number) => void;
}) {
  const data = positions.map((position) => ({
    ply: position.ply,
    wp: Number(winProbability(position.eval_after).toFixed(2)),
    label: position.label,
    critical: position.is_critical,
  }));

  return (
    <div className="rounded-card border border-line bg-card p-4" data-testid="eval-graph">
      <h3 className="text-sm font-semibold text-muted">Win probability (White)</h3>
      <div className="mt-2 h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis dataKey="ply" label={{ value: "Ply", position: "insideBottomRight", offset: -2 }} domain={[0, "dataMax"]} allowDecimals={false} />
            <YAxis domain={[0, 100]} label={{ value: "WP%", angle: -90, position: "insideLeft" }} />
            <Tooltip contentStyle={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
              formatter={(value: number | string, _name, item) => [
                `${value}%`,
                `ply ${(item?.payload as { ply?: number })?.ply ?? "?"} · ${(item?.payload as { label?: string })?.label ?? ""}`,
              ]}
            />
            <ReferenceLine y={50} stroke="#94a3b8" />
            <Line
              dataKey="wp"
              stroke="var(--move-best)"
              strokeWidth={2}
              dot={(props) => {
                const { cx, cy, payload } = props as unknown as {
                  cx?: number;
                  cy?: number;
                  payload?: { ply: number; critical: boolean };
                };
                const ply = payload?.ply ?? 0;
                const critical = payload?.critical ?? false;
                return (
                  <circle
                    key={`ply-${ply}`}
                    cx={cx ?? 0}
                    cy={cy ?? 0}
                    r={critical ? 6 : 4}
                    fill={critical ? "var(--error)" : "var(--move-best)"}
                    className="cursor-pointer"
                    data-testid={`graph-point-${ply}`}
                    data-ply={ply}
                    role="button"
                    tabIndex={0}
                    aria-label={`Ply ${ply}${critical ? " critical" : ""}`}
                    onClick={() => onSelectPly(ply)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        onSelectPly(ply);
                      }
                    }}
                  />
                );
              }}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <p className="mt-1 text-xs text-muted">
        Selected ply: {selectedPly}. Red points are critical moments.
      </p>
    </div>
  );
}
