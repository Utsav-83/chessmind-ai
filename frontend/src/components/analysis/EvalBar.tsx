"use client";
import { Chess } from "chess.js";
import type { Arrow } from "react-chessboard/dist/chessboard/types";
import type { components } from "../../api/schema";
import { winProbability } from "../../lib/win-probability";
export { winProbability } from "../../lib/win-probability";

type PositionAnalysis = components["schemas"]["PositionAnalysis"];
type Evaluation = components["schemas"]["Evaluation"];

/** Re-export formatEval from AnalysisReport for consistent formatting. */
export function formatEval(value: Evaluation): string {
  if (typeof value.mate_in === "number") return value.mate_in > 0 ? `M${value.mate_in}` : `-M${Math.abs(value.mate_in)}`;
  return `${((value.cp ?? 0) / 100).toFixed(2)}`;
}

/** Arrow for the engine's best move, if available. */
export function bestMoveArrow(position: PositionAnalysis | undefined): Arrow | undefined {
  const uci = position?.best_move;
  if (!uci || uci.length < 4) return undefined;
  return [uci.slice(0, 2), uci.slice(2, 4), "#f59e0b"] as Arrow;
}

/** Text label for the eval bar (aria-label). */
export function evalBarAriaLabel(wp: number): string {
  return `White has about ${wp}% chance to win`;
}

/** Vertical evaluation bar component. */
interface EvalBarProps {
  /** The currently selected position analysis, or undefined if none. */
  selectedPosition?: PositionAnalysis;
  evaluation?: Evaluation;
  flipped?: boolean;
  /** Whether the bar should be shown (e.g., when analysis is ready). */
  visible?: boolean;
  /** Callback when the user clicks the best-move arrow (optional, for external handling). */
  onArrowClick?: () => void;
}

export function EvalBar({ selectedPosition, evaluation, visible = true, flipped = false, onArrowClick }: EvalBarProps) {
  if (!visible) return null;

  // No analysis data available - show neutral bar with message
  const evalAfter = evaluation ?? selectedPosition?.eval_after;
  if (!evalAfter) {
    const ariaLabel = "Analysis not available for this position";
    return (
      <div className="relative h-full w-9">
        <div
          className="eval-bar absolute top-0 bottom-0 left-0 w-8 flex flex-col items-center justify-between p-0.5"
          role="img"
          aria-label={ariaLabel}
          data-testid="eval-bar"
        >
          <div className="text-[10px] font-semibold text-muted uppercase tracking-wider text-center" data-testid="eval-bar-label">
            {"N/A"}
          </div>
          <div className={`flex-1 w-full relative flex overflow-hidden rounded border border-slate-400 ${flipped ? "flex-col" : "flex-col-reverse"}`} data-testid="eval-bar-fill">
            <div
              className="h-full bg-slate-300 min-h-[1px]"
              style={{ height: "50%" }}
              data-testid="eval-bar-white"
            />
            <div
              className="h-full bg-slate-300 min-h-[1px]"
              style={{ height: "50%" }}
              data-testid="eval-bar-black"
            />
          </div>
        </div>
        <p className="sr-only" data-testid="eval-bar-message">{ariaLabel}</p>
      </div>
    );
  }

  const wp = Math.round(winProbability(evalAfter));
  const evalText = formatEval(evalAfter);
  const ariaLabel = evalBarAriaLabel(wp);
  const arrow = bestMoveArrow(selectedPosition);

  const whiteHeight = `${wp}%`;
  const blackHeight = `${100 - wp}%`;

  return (
    <div className="relative h-full w-9">
      <div
        className="eval-bar absolute top-0 bottom-0 left-0 w-8 flex flex-col items-center justify-between p-0.5"
        role="img"
        aria-label={ariaLabel}
        data-testid="eval-bar"
      >
        <div className="text-[10px] font-semibold text-muted uppercase tracking-wider text-center" data-testid="eval-bar-label">
          {evalText}
        </div>
        <div className={`flex-1 w-full relative flex overflow-hidden rounded border border-slate-400 ${flipped ? "flex-col" : "flex-col-reverse"}`} data-testid="eval-bar-fill">
          <div
            className="h-full bg-white min-h-[1px]"
            style={{ height: whiteHeight }}
            data-testid="eval-bar-white"
          />
          <div
            className="h-full bg-slate-900 min-h-[1px]"
            style={{ height: blackHeight }}
            data-testid="eval-bar-black"
          />
        </div>
      </div>
      {onArrowClick && arrow && (
        <button
          type="button"
          className="eval-bar-arrow absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-lg hover:bg-amber-400 transition-opacity duration-150"
          onClick={onArrowClick}
          aria-label={`Show best move ${sanFromUci(selectedPosition?.fen ?? "", selectedPosition?.best_move)}`}
          data-testid="eval-bar-arrow"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M12 5l7 7-7 7" />
          </svg>
        </button>
      )}
    </div>
  );
}

/** Convert a UCI move (from the position before the move) to SAN for aria-label. */
function sanFromUci(fen: string, uci: string | null | undefined): string {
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