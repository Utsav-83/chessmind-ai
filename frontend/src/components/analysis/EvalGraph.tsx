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

import {describe} from "./review";
import {sanFromUci} from "./AnalysisReport";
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
    number:position.fen.split(" ")[5],
    move:position.played_move?"Move "+position.fen.split(" ")[5]+" · "+(position.fen.split(" ")[1]==="w"?"White":"Black")+" "+sanFromUci(position.fen,position.played_move):"Start",
    loss:(position.eval_loss??0).toFixed(1),
    wp: Number(winProbability(position.eval_after).toFixed(2)),
    label: position.label,
    critical: position.is_critical,
  }));

  const current=data.find(p=>p.ply===selectedPly);
  return (
    <div className="rounded-card border border-line bg-card p-4" data-testid="eval-graph">
      <h3 className="text-lg font-semibold">Biggest swings</h3>
      <p className="text-sm text-muted">Select a turning point to replay it. The graph tracks White’s estimated win chance.</p>
      {positions.filter(p=>p.played_move&&(p.eval_loss??0)>0).sort((a,b)=>(b.eval_loss??0)-(a.eval_loss??0)).slice(0,3).map(p=>
        <button key={p.ply} className="block w-full rounded-control bg-raised my-2 p-3 text-left text-sm" onClick={()=>onSelectPly(p.ply)}>
          <strong>{p.label} · </strong>{describe(p)}
        </button>)}
      <div className="mt-2 h-56 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" />
            <XAxis dataKey="ply" tickFormatter={ply=>data.find(p=>p.ply===ply)?.number??""} label={{ value: "Move", position: "insideBottomRight", offset: -2 }} domain={[0, "dataMax"]} allowDecimals={false} />
            <YAxis domain={[0, 100]} label={{ value: "White %", angle: -90, position: "insideLeft" }} />
            <Tooltip contentStyle={{ background: "var(--bg-card)", borderColor: "var(--border)" }}
              labelFormatter={ply=>data.find(p=>p.ply===ply)?.move??""}
              formatter={(value: number | string, _name, item) => [
                `${value}%`,
                "White win chance · "+(item?.payload as {label?:string})?.label,
              ]}
            />
            <ReferenceLine y={50} stroke="#94a3b8" />
            <Line
              isAnimationActive={false}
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
        {current?current.move+" · "+current.label+" · "+current.loss+" points lost · White win chance "+current.wp+"%. ":""}Red points are critical moments.
      </p>
    </div>
  );
}
