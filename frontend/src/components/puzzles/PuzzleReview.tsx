"use client";

import { Chess } from "chess.js";
import { useMemo, useState } from "react";
import { EvalBar } from "../analysis/EvalBar";
import { ChessBoard } from "../newui/board/ChessBoard";
import { EngineLines, useLiveAnalysis } from "../analysis/LiveAnalysis";

type Props = { start: string; solution: string[]; onClose: () => void; onNext: () => void };
const button = "rounded-control border border-line px-3 py-2 text-sm hover:bg-raised disabled:opacity-50";

export function PuzzleReview({ start, solution, onClose, onNext }: Props) {
  const [moves, setMoves] = useState<string[]>([]);
  const board = useMemo(() => {
    const game = new Chess(start);
    for (const move of moves) game.move(move);
    return game;
  }, [start, moves]);
  const fen = board.fen();
  const flipped = start.split(" ")[1] === "b";
  const over = board.isGameOver();
  const analysis = useLiveAnalysis(board);
  const { best, arrow, evaluation } = analysis;

  function play(from: string, to: string, promotion?: string) {
    const next = new Chess(fen).move({ from, to, promotion });
    setMoves([...moves, next.san]);
  }

  return <>
    <h1>Puzzle analysis</h1>
    <section className="mt-6 grid items-start gap-6 lg:grid-cols-[1.25fr_1fr]">
      <div className="grid grid-cols-[2.25rem_1fr] gap-2" data-testid="puzzle-board">
        <EvalBar flipped={flipped} evaluation={evaluation} />
        <ChessBoard fen={fen} orientation={flipped ? "black" : "white"} viewOnly={over}
          onMove={play} showBestMoveArrow={arrow && !over}
          bestMoveArrow={best && { from: best.move.slice(0, 2), to: best.move.slice(2, 4) }} />
      </div>
      <div className="space-y-4 rounded-card border border-line bg-card p-5">
        <h2 className="text-xl font-semibold">{board.isCheckmate() ? "Checkmate" : over ? "Draw" :
          board.turn() === "w" ? "White to move" : "Black to move"}</h2>
        <p className="text-sm text-muted">Try a different move for either side. Select a Stockfish line to play its first move.</p>
        {solution.length > 0 && <p>Solution: {solution.join(" ")}</p>}
        {moves.length > 0 && <p data-testid="variation-line">Your line: {moves.join(" ")}</p>}
        <div className="flex flex-wrap gap-2">
          <button className={button} disabled={!moves.length} onClick={() => setMoves(moves.slice(0, -1))}>Undo move</button>
          <button className={button} disabled={!moves.length} onClick={() => setMoves([])}>Reset position</button>
        </div>
        <EngineLines analysis={analysis} play={play} />
        <div className="flex flex-wrap gap-2">
          <button className={button} onClick={onClose}>Back to result</button>
          <button className="rounded-control bg-accent px-4 py-2 font-semibold text-accent-text" onClick={onNext}>Next puzzle</button>
        </div>
      </div>
    </section>
  </>;
}
