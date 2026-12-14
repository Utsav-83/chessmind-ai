"use client";

import {ChessLoader} from "../ChessLoader";
import type { Chess } from "chess.js";
import { useEffect, useState } from "react";
import { formatEval } from "./EvalBar";
import { evaluatePosition, type EngineLine } from "../puzzles/evaluate";

const recent=new Map<string,EngineLine[]>();
const pending=new Map<string,Promise<EngineLine[]>>();
function analyse(fen:string){
  const running=pending.get(fen);
  if(running)return running;
  const request=evaluatePosition(fen).catch(()=>[]).finally(()=>pending.delete(fen));
  pending.set(fen,request);
  return request;
}
export function useLiveAnalysis(board: Chess, enabled = true, saved?:EngineLine) {
  const fen = board.fen();
  const over = board.isGameOver();
  const [result, setResult] = useState<{ fen: string; lines: EngineLine[] }>();
  const [arrow, setArrow] = useState(false);
  const [retry, setRetry] = useState(0);
  const lines = saved?[saved]:result?.fen === fen ? result.lines : recent.get(fen);
  const best = lines?.[0];
  // D17: terminal positions have a known result, so skip the engine.
  const terminalScore = board.isCheckmate() ? (board.turn() === "w" ? -10000 : 10000) : 0;
  const evaluation: EngineLine["score"] | undefined = over
    ? { perspective: "white", cp: terminalScore }
    : best?.score;

  useEffect(() => {
    if (over || !enabled || saved || recent.has(fen)) return;
    let current = true;
    const timer = setTimeout(async () => {
      const lines = await analyse(fen);
      if(lines.length){
        if(recent.size>=256) recent.delete(recent.keys().next().value!);
        recent.set(fen,lines);
      }
      if (current) setResult({ fen, lines });
    }, 75);
    return () => { current = false; clearTimeout(timer); };
  }, [fen, over, retry, enabled,saved]);

  return {
    lines, best, evaluation, over, arrow, setArrow:(value:boolean)=>setArrow(value),
    retry: () => { setResult(undefined); setRetry(value => value + 1); },
  };
}

type Props = {
  analysis: ReturnType<typeof useLiveAnalysis>;
  play: (from: string, to: string, promotion?: string) => void;
  disabled?: boolean;
};

export function EngineLines({ analysis, play, disabled }: Props) {
  const { lines, best, arrow, setArrow, retry, over } = analysis;
  if (over) return null;
  return (
    <div className="space-y-2 border-t border-line pt-4" aria-live="polite">
      <h3 className="font-semibold">Stockfish</h3>
      {!lines ? <ChessLoader label="Analyzing position..."/> : !best ? <p>Stockfish unavailable. <button className="rounded-control border border-line px-3 py-2"
        onClick={retry}>Retry</button></p> : <>
        {lines.map(({ move, score, san }) => <button key={move} data-testid="engine-line"
          className="block w-full rounded-control bg-raised p-3 text-left text-sm hover:underline"
          disabled={disabled} onClick={() => play(move.slice(0, 2), move.slice(2, 4), move[4])}>
          <strong className="mr-3 text-move-best">{formatEval(score)}</strong>{san}
        </button>)}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={arrow}
          onChange={event => setArrow(event.target.checked)} />Show best move arrow</label>
        <p className="text-xs text-muted">Positive scores favor White. Negative scores favor Black. M means mate.</p>
      </>}
    </div>
  );
}
