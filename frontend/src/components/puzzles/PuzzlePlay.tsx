"use client";
import { Chessboard } from "react-chessboard";
import { Chess, type Move, type Square } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, api } from "../../api/client";
import type { components } from "../../api/schema";
import { mockedDomains } from "../../mocks/config";

type Puzzle = components["schemas"]["Puzzle"];
type Attempt = components["schemas"]["Attempt"];
type Hint = components["responses"]["Hint"]["content"]["application/json"];

type Phase = "playing" | "solved" | "failed" | "gave_up" | "waiting_engine";

export function isUci(value: string): boolean {
  return /^[a-h][1-8][a-h][1-8][nbrqk]?$/.test(value);
}

export function toUci(move: Move): string {
  return `${move.from}${move.to}${move.promotion ?? ""}`;
}

export function uciFromDrop(source: Square, target: Square, piece: string): string {
  // piece is like "wp", "wN", "bK" etc. — second char is piece type (p/n/b/r/q/k)
  const pieceType = piece.length >= 2 ? piece[1].toLowerCase() : "";
  const isPawn = pieceType === "p";
  const targetRank = target[1];
  const promotionRank = piece[0] === "w" ? "8" : "1";
  if (isPawn && targetRank === promotionRank) {
    return `${source}${target}q`;
  }
  return `${source}${target}`;
}

export function buildSanFromSolution(fen: string, solverMoves: string[], engineReplies: Record<string, string>): string[] {
  const chess = new Chess(fen);
  const sanMoves: string[] = [];
  let moveNumber = 1;

  for (let i = 0; i < solverMoves.length; i++) {
    const solverMove = solverMoves[i];
    const from = solverMove.slice(0, 2);
    const to = solverMove.slice(2, 4);
    const promotion = solverMove.slice(4) || undefined;

    // White's move (solver)
    const move = chess.move({ from, to, promotion });
    if (move) {
      const prefix = i % 2 === 0 ? `${moveNumber}. ` : "";
      sanMoves.push(`${prefix}${move.san}`);
      if (i % 2 === 1) moveNumber++;
    }

    // Engine reply (black's move) if not the last solver move
    if (i < solverMoves.length - 1) {
      const canonical = `${move?.from}${move?.to}${move?.promotion ?? ""}`;
      const reply = engineReplies[canonical];
      if (reply) {
        const rFrom = reply.slice(0, 2);
        const rTo = reply.slice(2, 4);
        const rPromotion = reply.slice(4) || undefined;
        const replyMove = chess.move({ from: rFrom, to: rTo, promotion: rPromotion });
        if (replyMove) {
          sanMoves.push(replyMove.san);
          moveNumber++;
        }
      }
    }
  }

  return sanMoves;
}

export function PuzzlesPage() {
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [loadError, setLoadError] = useState("");
  const [fen, setFen] = useState("");
  const [phase, setPhase] = useState<Phase>("playing");
  const [feedback, setFeedback] = useState("");
  const [hint, setHint] = useState("");
  const [hintCount, setHintCount] = useState(0);
  const [remainingHints, setRemainingHints] = useState<number | null>(null);
  const [submitted, setSubmitted] = useState<string[]>([]);
  const [lastAttempt, setLastAttempt] = useState<Attempt | null>(null);
  const [solution, setSolution] = useState<string[]>([]);
  const [textMove, setTextMove] = useState("");
  const [textError, setTextError] = useState("");
  const [status, setStatus] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef<number | null>(null);
  const submittedRef = useRef<string[]>([]);
  const initialLoad = useRef(false);

  const sideToMove = useMemo(() => {
    if (!fen) return "white";
    return fen.split(" ")[1] === "b" ? "black" : "white";
  }, [fen]);

  const loadPuzzle = useCallback(async (theme?: string) => {
    try {
      const themeQuery = theme && mockedDomains.includes("puzzles") ? `?theme=${encodeURIComponent(theme)}` : "";
      const next = await api<Puzzle>(`/api/v1/puzzles/next${themeQuery}`);
      setPuzzle(next);
      setFen(next.fen);
      setPhase("playing");
      setFeedback("");
      setHint("");
      setHintCount(0);
      setRemainingHints(null);
      submittedRef.current = [];
      setSubmitted([]);
      setLastAttempt(null);
      setSolution([]);
      setTextMove("");
      setTextError("");
      setStatus("");
      setLoadError("");
      setElapsed(0);
      startedAt.current = Date.now();
    } catch (cause) {
      setPuzzle(null);
      setLoadError(cause instanceof ApiError ? cause.message : "Puzzle could not be loaded.");
    }
  }, []);

  const loadFollowing = useCallback(() => {
    void loadPuzzle();
  }, [loadPuzzle]);

  useEffect(() => {
    if (initialLoad.current) return;
    initialLoad.current = true;
    const theme = mockedDomains.includes("puzzles")
      ? new URLSearchParams(window.location.search).get("theme") ?? undefined
      : undefined;
    void loadPuzzle(theme);
  }, [loadPuzzle]);

  useEffect(() => {
    if (startedAt.current == null || phase !== "playing") return;
    const timer = setInterval(() => {
      if (startedAt.current != null) setElapsed(Date.now() - startedAt.current);
    }, 200);
    return () => clearInterval(timer);
  }, [phase]);

  function durationMs(): number {
    return startedAt.current == null ? 0 : Math.max(0, Date.now() - startedAt.current);
  }

  const submitMoves = useCallback(
    async (moves: string[], options: { giveUp?: boolean; boardFen?: string } = {}) => {
      if (!puzzle) return;
      const board = options.boardFen ?? fen;
      try {
        const attempt = await api<Attempt & { status?: string; engine_reply?: string }>(
          `/api/v1/puzzles/${puzzle.id}/attempts`,
          {
            method: "POST",
            body: JSON.stringify({
              submitted_moves: moves,
              hints_used: hintCount,
              duration_ms: durationMs(),
              ...(options.giveUp ? { give_up: true } : {}),
            }),
          },
        );
        setLastAttempt(attempt);
        const serverStatus = attempt.status ?? (attempt.is_correct ? "correct" : "incorrect");

        if (serverStatus === "correct") {
          const sol = (attempt.solution_json as { solver_moves?: string[]; engine_replies?: Record<string, string> } | undefined);
          const sanMoves = buildSanFromSolution(puzzle.fen, sol?.solver_moves ?? [], sol?.engine_replies ?? {});
          setSolution(sanMoves);
          setPhase("solved");
          setFeedback("Correct — puzzle solved.");
          setStatus(`Solved in ${durationMs()} ms · hints ${attempt.hints_used}`);
          setHint("");
          setRemainingHints(null);
          return;
        }

        if (serverStatus === "gave_up") {
          const sol = (attempt.solution_json as { solver_moves?: string[]; engine_replies?: Record<string, string> } | undefined);
          const sanMoves = buildSanFromSolution(puzzle.fen, sol?.solver_moves ?? [], sol?.engine_replies ?? {});
          setSolution(sanMoves);
          setPhase("gave_up");
          setFeedback("Solution revealed after give-up.");
          setStatus("Gave up — solution shown.");
          setHint("");
          setRemainingHints(null);
          return;
        }

        if (serverStatus === "in_progress") {
          const reply = attempt.engine_reply;
          if (reply && reply.length >= 4) {
            try {
              const chess = new Chess(board);
              chess.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply.slice(4) || undefined });
              setFen(chess.fen());
              setFeedback(`Engine replied ${reply}. Your move again.`);
              setStatus("Waiting for your next move.");
              setPhase("playing");
              setRemainingHints(null);
              return;
            } catch {
              setFeedback("Engine reply could not be applied.");
              setPhase("playing");
              setRemainingHints(null);
              return;
            }
          }
          setFeedback("Correct so far. Continue.");
          setPhase("playing");
          setRemainingHints(null);
          return;
        }

        setPhase("playing");
        submittedRef.current = [];
        setSubmitted([]);
        if (puzzle) setFen(puzzle.fen);
        setFeedback("Incorrect move. Attempt recorded — try another move.");
        setHint("");
        setRemainingHints(null);
      } catch (cause) {
        setFeedback(cause instanceof ApiError ? cause.message : "Attempt could not be submitted.");
        setHint("");
        setRemainingHints(null);
      }
    },
    [fen, hintCount, puzzle],
  );

  function tryMove(uci: string): boolean {
    if (!puzzle || phase !== "playing") return false;
    const promotion = uci.slice(4) ? uci.slice(4).toLowerCase() : undefined;
    const chess = new Chess(fen);
    try {
      const preview = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion });
      if (!preview) {
        setTextError("Illegal move.");
        setFeedback("Illegal move. Try again.");
        return false;
      }
      chess.undo();
    } catch {
      setTextError("Illegal move.");
      setFeedback("Illegal move. Try again.");
      return false;
    }

    const next = [...submittedRef.current, uci];
    submittedRef.current = next;
    setSubmitted(next);
    setTextError("");
    const board = new Chess(fen);
    board.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion });
    const boardFen = board.fen();
    setFen(boardFen);
    setPhase("waiting_engine");
    void submitMoves(next, { boardFen });
    return true;
  }

  async function requestHint() {
    if (!puzzle || phase !== "playing") return;
    try {
      const reply = await api<Hint & { remaining_for_move?: number }>(`/api/v1/puzzles/${puzzle.id}/hint`, {
        method: "POST",
        body: JSON.stringify({ submitted_moves: submitted }),
      });
      if (reply) {
        setHint(reply.hint);
        setHintCount(reply.hints_used);
        setRemainingHints(reply.remaining_for_move ?? null);
      } else {
        setHint("No more hints for this move.");
        setRemainingHints(0);
      }
    } catch (cause) {
      setFeedback(cause instanceof ApiError ? cause.message : "Hint unavailable.");
    }
  }

  async function showSolution() {
    if (!puzzle || (phase !== "playing" && phase !== "waiting_engine")) return;
    await submitMoves(submitted, { giveUp: true });
  }

  function submitText(event: React.FormEvent) {
    event.preventDefault();
    if (!puzzle || phase !== "playing") return;
    const raw = textMove.trim();
    if (!raw) return;
    setTextMove("");

    if (isUci(raw)) {
      tryMove(raw);
      return;
    }

    const chess = new Chess(fen);
    let move: Move | null = null;
    try {
      move = chess.move(raw);
    } catch {
      move = null;
    }
    if (!move) {
      setTextError("Enter a legal SAN move (e.g. Ra8#) or UCI (e.g. a1a8).");
      return;
    }
    tryMove(toUci(move));
  }

  const onPieceDrop = useCallback(
    (source: Square, target: Square, piece: string): boolean => {
      if (!puzzle || phase !== "playing") return false;
      const boardPiece = new Chess(fen).get(source);
      const dropPiece = boardPiece?.type === "p" ? `${boardPiece.color}p` : piece;
      return tryMove(uciFromDrop(source, target, dropPiece));
    },
    [fen, phase, puzzle, submitted],
  );

  const objective =
    phase === "solved"
      ? "Solved."
      : phase === "gave_up"
        ? "Solution shown after give-up."
        : phase === "failed"
          ? "Attempt recorded as incorrect. Start the next puzzle when ready."
          : phase === "waiting_engine"
            ? "Checking your move…"
            : `${sideToMove === "white" ? "White" : "Black"} to move: find the best move`;

  return (
    <>
      <h1 className="text-4xl font-bold">Puzzles</h1>

      <section className="mt-8 grid gap-6 lg:grid-cols-2" data-testid="puzzle-workspace">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-lg font-semibold text-slate-800" data-testid="puzzle-objective">
              {objective}
            </p>
            {puzzle && (
              <span
                className="rounded border border-slate-300 bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800"
                data-testid="puzzle-theme"
              >
                {puzzle.theme.replaceAll("_", " ")} · {puzzle.difficulty}
              </span>
            )}
          </div>

          <div className="mt-4 max-w-[480px]" data-testid="puzzle-board" role="img" aria-label="Puzzle board">
            <Chessboard
              id="puzzle-board"
              position={fen}
              onPieceDrop={onPieceDrop}
              arePiecesDraggable={phase === "playing"}
              autoPromoteToQueen
              boardWidth={480}
              animationDuration={150}
            />
          </div>

          <p className="mt-3 text-sm text-slate-700" data-testid="puzzle-timer">
            duration_ms: {elapsed}
          </p>
          <p className="mt-1 text-sm text-slate-700" data-testid="puzzle-feedback" role="status">
            {feedback || "Make a move on the board or enter SAN/UCI below."}
          </p>
          {solution.length > 0 && (
            <p className="mt-2 text-sm font-medium text-slate-900" data-testid="puzzle-solution">
              Solution: {solution.join(" ")}
            </p>
          )}
          {lastAttempt && (
            <dl className="mt-3 grid gap-1 text-sm text-slate-700" data-testid="puzzle-attempt">
              <div className="flex justify-between gap-2"><dt>is_correct</dt><dd>{String(lastAttempt.is_correct)}</dd></div>
              <div className="flex justify-between gap-2"><dt>hints_used</dt><dd data-testid="puzzle-hints-used">{lastAttempt.hints_used}</dd></div>
              <div className="flex justify-between gap-2"><dt>duration_ms</dt><dd>{lastAttempt.duration_ms ?? 0}</dd></div>
              <div className="flex justify-between gap-2"><dt>submitted</dt><dd data-testid="puzzle-submitted">{lastAttempt.submitted_moves.join(" ") || "—"}</dd></div>
            </dl>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-lg font-semibold text-slate-800">Controls</h2>
          <p className="mt-1 text-sm text-slate-600">
            Drag pieces or type SAN/UCI. The server holds the solution and reveals it only on solve or give-up.
          </p>

          <form className="mt-4 flex flex-wrap gap-2" onSubmit={submitText}>
            <label className="sr-only" htmlFor="puzzle-move">
              Move in SAN or UCI
            </label>
            <input
              id="puzzle-move"
              data-testid="puzzle-move-input"
              className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 font-mono text-sm text-slate-800 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-blue-700"
              placeholder="Ra8# or a1a8"
              value={textMove}
              onChange={(event) => setTextMove(event.target.value)}
              autoComplete="off"
              disabled={phase !== "playing"}
            />
            <button
              type="submit"
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-blue-300 disabled:opacity-60"
              data-testid="puzzle-move-submit"
              disabled={phase !== "playing" || textMove.trim().length === 0}
            >
              Play move
            </button>
          </form>
          {textError && (
            <p role="alert" className="mt-2 text-sm text-red-700" data-testid="puzzle-text-error">
              {textError}
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700 disabled:opacity-60"
              data-testid="puzzle-hint"
              onClick={() => void requestHint()}
              disabled={phase !== "playing" || remainingHints === 0}
            >
              {"Hint (" + hintCount + " used)"}
            </button>
            <button
              type="button"
              className="rounded-lg border border-amber-400 bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-amber-700 disabled:opacity-60"
              data-testid="puzzle-give-up"
              onClick={() => void showSolution()}
              disabled={phase === "solved" || phase === "gave_up" || phase === "failed"}
            >
              Show solution
            </button>
            <button
              type="button"
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-700"
              data-testid="puzzle-next"
              onClick={() => loadFollowing()}
            >
              Next puzzle
            </button>
          </div>

          {hint && (
            <p className="mt-4 rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950" data-testid="puzzle-hint-text">
              {hint}
            </p>
          )}
          {remainingHints === 0 && (
            <p className="mt-2 text-sm text-amber-700" data-testid="puzzle-hint-exhausted">
              No more hints for this move.
            </p>
          )}
          {status && (
            <p className="mt-3 text-sm text-slate-700" data-testid="puzzle-status">
              {status}
            </p>
          )}
          {loadError && (
            <p role="alert" className="mt-3 text-sm text-red-700" data-testid="puzzle-error">
              {loadError}
            </p>
          )}

          <details className="mt-4 rounded border border-slate-200 bg-slate-50 p-2 text-sm text-slate-700" data-testid="puzzle-debug">
            <summary className="cursor-pointer font-medium">Debug catalog</summary>
            <p className="mt-2 text-xs">
              Includes one rejected ambiguous candidate that is never served by /puzzles/next.
            </p>
          </details>
        </div>
      </section>
    </>
  );
}
