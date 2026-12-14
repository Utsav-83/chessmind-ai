"use client";

import {ChessLoader} from "../ChessLoader";
import Link from "next/link";
import { Chess } from "chess.js";
import { useMemo, useState } from "react";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
import { ChessBoard } from "../newui/board/ChessBoard";
import { EngineLines, useLiveAnalysis } from "./LiveAnalysis";
import { EvalBar } from "./EvalBar";

type ReplayProps = {
  fen: string;
  position?: components["schemas"]["PositionAnalysis"];
  arrows?:boolean;
  toggleArrows?:(v:boolean)=>void;
  nextPosition?:components["schemas"]["PositionAnalysis"];
  recordedMove?: string;
  preview?: boolean;
  flipped: boolean;
  onFlip: () => void;
  suggestion?: string;
  onBefore?: () => void;
};

const control = "rounded-control border border-line bg-card text-primary px-3 py-2 text-sm hover:bg-raised disabled:opacity-50";

export function ReplayBoard({ arrows,toggleArrows,nextPosition,fen, position, recordedMove, preview, flipped, onFlip, suggestion, onBefore }: ReplayProps) {
  const [variations,setVariations]=useState<string[][]>([]);
  const [line, setLine] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");
  const [error, setError] = useState("");
  const board = useMemo(() => {
    const chess = new Chess(fen);
    for (const move of line) chess.move(move);
    return chess;
  }, [fen, line]);
  const visibleFen = board.fen();
  const latest = board.history({ verbose: true }).at(-1);
  const lastMove = latest ?? (recordedMove ? { from: recordedMove.slice(0, 2), to: recordedMove.slice(2, 4) } : null);
  const branch = line.length > 0;

  const storedLine=!branch&&nextPosition?.best_move&&nextPosition.pv?.length?{
    move:nextPosition.best_move,san:nextPosition.pv.join(" "),score:nextPosition.eval_before
  }:undefined;
  const live=useLiveAnalysis(board,!preview,storedLine);
  const analysis=toggleArrows?{...live,arrow:!!arrows,setArrow:toggleArrows}:live;
  const arrowMove = analysis.arrow ? analysis.best?.move : branch ? undefined : suggestion;

  function play(from: string, to: string, promotion?: string) {
    const next = new Chess(visibleFen).move({ from, to, promotion });
    changeLine([...line, next.san]);
  }

  function changeLine(next: string[]) {
    if(line.length>next.length||!line.every((san,i)=>san===next[i])){
      setVariations(old=>[line,...old.filter(v=>v.join(" ")!==line.join(" "))].slice(0,6));
    }
    setLine(next);
    setSaved("");
    setError("");
  }

  async function saveVariation() {
    if (saving || saved) return;
    setSaving(true);
    setError("");
    try {
      const copy = new Chess(fen);
      for (const move of line) copy.move(move);
      copy.setHeader("Event", "Analysis variation");
      copy.setHeader("White", "White");
      copy.setHeader("Black", "Black");
      const form = new FormData();
      form.append("file", new File([copy.pgn()], "variation.pgn", { type: "application/x-chess-pgn" }));
      const game = await api<components["schemas"]["Game"]>("/api/v1/games/upload", { method: "POST", body: form });
      setSaved(game.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not save this variation.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <div className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-1">
        <EvalBar
          evaluation={preview || (analysis.over && !branch && position) ? undefined : analysis.evaluation}
          selectedPosition={branch ? undefined : position} flipped={flipped} onArrowClick={onBefore} />
        <div role="group" aria-label="Chessboard">
          <ChessBoard
            fen={visibleFen}
            orientation={flipped ? "black" : "white"}
            lastMove={lastMove}
            showBestMoveArrow={!!arrowMove}
            bestMoveArrow={arrowMove ? { from: arrowMove.slice(0, 2), to: arrowMove.slice(2, 4) } : null}
            viewOnly={saving || board.isGameOver()}
            onMove={play}
          />
        </div>
      </div>
      <div data-testid="board-fen" data-fen={visibleFen} className="sr-only">{visibleFen}</div>
      <p className="mt-3 text-sm" aria-live="polite">
        {board.isCheckmate() ? "Checkmate. Go back to explore another move." : board.isDraw() ? "Draw." :
          (board.turn() === "w" ? "White" : "Black") + " to move. Select a piece and a highlighted square to explore."}
      </p>
      {branch && <p data-testid="variation-line" className="mt-2 font-semibold">Your variation · {line.join(" ")}</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        <button className={control} onClick={onFlip}>Flip board</button>
        {branch && (
          <>
            <button className={control} disabled={saving} onClick={() => changeLine(line.slice(0, -1))}>Undo move</button>
            <button className={control} disabled={saving} onClick={() => changeLine([])}>Return to game</button>
            {!preview && (saved ? <Link className={control} href={`/games/${saved}`}>Open variation for analysis</Link> :
              <button className="rounded-control bg-accent px-3 py-2 text-sm font-semibold text-accent-text" disabled={saving} onClick={saveVariation}>
                {saving ? "Saving…" : "Save variation as a game"}
              </button>)}
          </>
        )}
      </div>
      {variations.filter(v=>v.join(" ")!==line.join(" ")).map(v=>
        <button key={v.join(" ")} className={control+" mt-2 mr-2"} onClick={()=>changeLine(v)}>Reopen line · {v.join(" ")}</button>)}
      {saving && <ChessLoader label="Saving variation…"/>}
      {!preview && !analysis.over && <div className="mt-4">
        <EngineLines analysis={analysis} play={play} disabled={saving} />
        <small>Select a line to play its first move. The original game stays unchanged.</small>
      </div>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
