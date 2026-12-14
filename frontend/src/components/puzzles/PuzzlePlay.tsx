"use client";
import {useAuth} from "../../auth/context";
import {ChessLoader} from "../ChessLoader";
import Link from "next/link";
import { PuzzleReview } from "./PuzzleReview";
import { ChessBoard } from "../newui/board/ChessBoard";
import { Chess, type Move } from "chess.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, api } from "../../api/client";
import type { components } from "../../api/schema";
import { mockedDomains } from "../../mocks/config";

type Puzzle = components["schemas"]["Puzzle"];
type Attempt = components["schemas"]["Attempt"];
type Hint = components["responses"]["Hint"]["content"]["application/json"];

type Phase = "playing" | "solved" | "failed" | "gave_up" | "waiting_engine";

export function isUci(value: string): boolean {
  return /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(value);
}

export function toUci(move: Move): string {
  return `${move.from}${move.to}${move.promotion ?? ""}`;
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
  const {user}=useAuth();
  const key="chessmind.tactics.v1:"+user?.id;
  const [scores,setScores]=useState<boolean[]>([]);
  const assisted=useRef(false);
  const seen=useRef<string[]>([]);
  const percent=scores.length?Math.round(scores.filter(Boolean).length*100/scores.length):0;
  const band=scores.length<5?"Calibrating":percent>=80?"Consistent":percent>=50?"Developing":"Building fundamentals";
  const store=useCallback((next:boolean[])=>{
    setScores(next);
    try{localStorage.setItem(key,JSON.stringify({seen:seen.current,scores:next}));}
    catch{ /* The current tab still tracks results. */ }
  },[key]);
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [fen, setFen] = useState("");
  const [positions, setPositions] = useState<string[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const current = cursor ?? positions.length - 1;
  const browsing = cursor !== null;
  const [phase, setPhase] = useState<Phase>("playing");
  const [feedback, setFeedback] = useState("");
  const [review, setReview] = useState(false);
  const [hintPending, setHintPending] = useState(false);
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

  const loadPuzzle = useCallback(async (theme?: string,prior=scores) => {
    setLoading(true);
    try {
      const themeQuery = theme && mockedDomains.includes("puzzles") ? `?theme=${encodeURIComponent(theme)}` : "";
      const next = await api<Puzzle>(`/api/v1/puzzles/next${themeQuery}`,
        mockedDomains.includes("puzzles")&&seen.current.length?{headers:{"x-practice-history":seen.current.join(",")}}:{});
      assisted.current=false;
      seen.current=[...seen.current.filter(id=>id!==next.id),next.id].slice(-100);
      try{localStorage.setItem(key,JSON.stringify({seen:seen.current,scores:prior}));}catch{ /* Storage optional. */ }
      setReview(false);
      setPuzzle(next);
      setFen(next.fen);
      setPositions([next.fen]);
      setCursor(null);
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
    } finally {
      setLoading(false);
    }
  }, [key,scores]);

  const loadFollowing = useCallback(() => {
    void loadPuzzle();
  }, [loadPuzzle]);

  useEffect(() => {
    if (initialLoad.current) return;
    initialLoad.current = true;
    let prior:boolean[]=[];
    try{
      const saved=JSON.parse(localStorage.getItem(key)??"{}");
      if(Array.isArray(saved.seen))seen.current=saved.seen;
      if(Array.isArray(saved.scores)){prior=saved.scores;setScores(prior);}
    }catch{ /* Start a fresh session. */ }
    const theme = mockedDomains.includes("puzzles")
      ? new URLSearchParams(window.location.search).get("theme") ?? undefined
      : undefined;
    void loadPuzzle(theme,prior);
  }, [loadPuzzle,key]);

  useEffect(() => {
    if (startedAt.current == null || phase !== "playing") return;
    const timer = setInterval(() => {
      if (startedAt.current != null) setElapsed(Date.now() - startedAt.current);
    }, 200);
    return () => clearInterval(timer);
  }, [phase, puzzle]);

  function durationMs(): number {
    return startedAt.current == null ? 0 : Math.max(0, Date.now() - startedAt.current);
  }

  const submitMoves = useCallback(
    async (moves: string[], options: { giveUp?: boolean; boardFen?: string } = {}) => {
      if (!puzzle) return;
      const board = options.boardFen ?? fen;
      try {
        const submittedMs = durationMs();
        const attempt = await api<Attempt & { status?: string; engine_reply?: string }>(
          `/api/v1/puzzles/${puzzle.id}/attempts`,
          {
            method: "POST",
            body: JSON.stringify({
              submitted_moves: moves,
              hints_used: hintCount,
              duration_ms: submittedMs,
              ...(options.giveUp ? { give_up: true } : {}),
            }),
          },
        );
        setLastAttempt({...attempt, duration_ms: attempt.duration_ms ?? submittedMs});
        const serverStatus = attempt.status ?? (attempt.is_correct ? "correct" : "incorrect");

        if(serverStatus==="incorrect")assisted.current=true;
        if(serverStatus==="correct"||serverStatus==="gave_up")
          store([...scores,serverStatus==="correct"&&!assisted.current&&!hintCount&&!attempt.hints_used].slice(-20));
        if (serverStatus === "correct") {
          const sol = (attempt.solution_json as { solver_moves?: string[]; engine_replies?: Record<string, string> } | undefined);
          const sanMoves = buildSanFromSolution(puzzle.fen, sol?.solver_moves ?? [], sol?.engine_replies ?? {});
          setSolution(sanMoves);
          setPositions(previous => [...previous, board]);
          const solvedMs = attempt.duration_ms ?? submittedMs;
          setElapsed(solvedMs);
          setPhase("solved");
          setFeedback("Correct — puzzle solved.");
          setStatus(`Solved in ${solvedMs} ms · hints ${attempt.hints_used}`);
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
              setPositions(previous => [...previous, board, chess.fen()]);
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
        setFen(puzzle.fen);
        setPositions([puzzle.fen]);
        setFeedback("Incorrect move. Attempt recorded — try another move.");
        setHint("");
        setRemainingHints(null);
      } catch (cause) {
        if (!options.giveUp) {
          submittedRef.current = moves.slice(0, -1);
          setSubmitted(submittedRef.current);
          setFen(fen);
        }
        setPhase("playing");
        setFeedback(cause instanceof ApiError ? cause.message : "Attempt could not be submitted.");
        setHint("");
        setRemainingHints(null);
      }
    },
    [fen, hintCount, puzzle,scores,store],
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
    setHint("");
    setFen(boardFen);
    setPhase("waiting_engine");
    void submitMoves(next, { boardFen });
    return true;
  }

  async function requestHint() {
    if (!puzzle || phase !== "playing") return;
    try {
      setHintPending(true);
      const reply = await api<Hint & { remaining_for_move?: number }>(`/api/v1/puzzles/${puzzle.id}/hint`, {
        method: "POST",
        body: JSON.stringify({ submitted_moves: submitted }),
      });
      if (reply) {
        setHint(reply.hint);
        setHintCount(reply.hints_used);
        setRemainingHints(reply.remaining_for_move ?? (reply.hint.startsWith("Play from ") ? 0 : null));
      } else {
        setHint("No more hints for this move.");
        setRemainingHints(0);
      }
    } catch (cause) {
      setFeedback(cause instanceof ApiError ? cause.message : "Hint unavailable.");
    } finally {
      setHintPending(false);
    }
  }

  async function showSolution() {
    if (!puzzle || (phase !== "playing" && phase !== "waiting_engine")) return;
    setPhase("waiting_engine");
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

  if (review && phase === "solved" && puzzle) {
    return <PuzzleReview start={puzzle.fen} solution={solution} onClose={() => setReview(false)} onNext={loadFollowing} />;
  }
  const locked = browsing || hintPending || phase !== "playing";
  const arrow = !browsing && phase === "playing" && hint.match(/^Play from ([a-h][1-8]) to ([a-h][1-8])/);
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-4xl font-bold">Puzzles</h1>
        <p className="text-sm text-muted mt-2">{band} · {scores.length?percent+"% independent in the last "+scores.length:"Complete five puzzles to see your level"}</p>
        <p className="text-xs text-muted">Practice level uses up to 20 recent results on this browser. Hints, retries and reveals count as assisted.</p></div>
        <Link href="/puzzles?personal=1" className="rounded-control border border-line px-4 py-2 hover:bg-raised">My game puzzles →</Link>
      </div>

      <section className="mt-6 grid items-start gap-6 lg:grid-cols-[1.25fr_1fr]" data-testid="puzzle-workspace">
        <div className="rounded-card border border-line bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-lg font-semibold text-primary" data-testid="puzzle-objective">
              {browsing ? "Reviewing earlier moves" : objective}
            </p>
            {puzzle && (
              <span
                className="rounded border border-line bg-raised px-2 py-0.5 text-xs font-medium text-primary"
                data-testid="puzzle-theme"
              >
                {puzzle.theme.replaceAll("_", " ")} · {puzzle.difficulty}
              </span>
            )}
          </div>

          <div className="mt-4" data-testid="puzzle-board" role="group" aria-label="Puzzle board">
            {fen && <ChessBoard
              fen={browsing ? positions[current] : fen}
              orientation={puzzle?.fen.split(" ")[1] === "b" ? "black" : "white"}
              bestMoveArrow={arrow ? { from: arrow[1], to: arrow[2] } : null}
              showBestMoveArrow={!!arrow}
              viewOnly={locked}
              onMove={(from, to, promotion) => tryMove(from + to + (promotion ?? ""))}
            />}
          </div>

          {positions.length > 1 && phase !== "waiting_engine" && (
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <button className="rounded-control border border-line px-3 py-2 disabled:opacity-40"
                disabled={current === 0 || hintPending} onClick={() => setCursor(current - 1)}>Previous move</button>
              <span aria-live="polite">{current} / {positions.length - 1}</span>
              <button className="rounded-control border border-line px-3 py-2 disabled:opacity-40"
                disabled={!browsing} onClick={() => setCursor(current + 1 === positions.length - 1 ? null : current + 1)}>Next move</button>
              {browsing && <button className="rounded-control bg-accent px-3 py-2 text-accent-text"
                onClick={() => setCursor(null)}>{phase === "playing" ? "Resume puzzle" : "Back to result"}</button>}
            </div>
          )}

          <p className="mt-3 text-sm text-muted" data-testid="puzzle-timer">
            Time · {Math.floor(elapsed / 60000)}:{String(Math.floor(elapsed / 1000) % 60).padStart(2, "0")}
          </p>
          <p className="mt-1 text-sm text-muted" data-testid="puzzle-feedback" role="status">
            {browsing ? "Return to the latest position to continue." : feedback || "Make a move on the board or enter SAN/UCI below."}
          </p>
          {solution.length > 0 && (
            <p className="mt-2 text-sm font-medium text-primary" data-testid="puzzle-solution">
              Solution: {solution.join(" ")}
            </p>
          )}
          {lastAttempt && (
            <dl className="mt-3 grid gap-1 text-sm text-muted" data-testid="puzzle-attempt">
              <div className="flex justify-between gap-2"><dt>Correct</dt><dd>{String(lastAttempt.is_correct)}</dd></div>
              <div className="flex justify-between gap-2"><dt>Hints used</dt><dd data-testid="puzzle-hints-used">{lastAttempt.hints_used}</dd></div>
              <div className="flex justify-between gap-2"><dt>Time (ms)</dt><dd>{lastAttempt.duration_ms ?? 0}</dd></div>
              <div className="flex justify-between gap-2"><dt>Moves</dt><dd data-testid="puzzle-submitted">{lastAttempt.submitted_moves.join(" ") || "—"}</dd></div>
            </dl>
          )}
        </div>

        <div className="rounded-card border border-line bg-card p-4">
          {phase === "solved" ? (
            <button className="rounded-control bg-accent px-4 py-2 font-semibold text-accent-text" onClick={() => setReview(true)}>Analyze puzzle</button>
          ) : <h2 className="text-lg font-semibold text-primary">Play a move</h2>}
          <p className="mt-1 text-sm text-muted">
            {phase === "solved" ? "Try other moves and compare Stockfish lines." : "Tap or drag a piece, or enter a move below."}
          </p>

          <form className="mt-4 flex flex-wrap gap-2" onSubmit={submitText}>
            <label className="sr-only" htmlFor="puzzle-move">
              Move in SAN or UCI
            </label>
            <input
              id="puzzle-move"
              data-testid="puzzle-move-input"
              className="min-w-0 flex-1 rounded-control border border-line px-3 py-2 font-mono text-sm text-primary placeholder:text-muted focus-visible:outline-2 focus-visible:outline-accent"
              placeholder="Ra8# or a1a8"
              value={textMove}
              onChange={(event) => setTextMove(event.target.value)}
              autoComplete="off"
              disabled={locked}
            />
            <button
              type="submit"
              className="rounded-control bg-accent px-4 py-2 text-sm font-semibold text-accent-text hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
              data-testid="puzzle-move-submit"
              disabled={locked || textMove.trim().length === 0}
            >
              Play move
            </button>
          </form>
          {textError && (
            <p role="alert" className="mt-2 text-sm text-error" data-testid="puzzle-text-error">
              {textError}
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="rounded-control border border-line bg-card px-4 py-2 text-sm font-medium text-primary hover:bg-raised focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
              data-testid="puzzle-hint"
              onClick={() => void requestHint()}
              disabled={locked || remainingHints === 0}
            >
              {"Hint (" + hintCount + " used)"}
            </button>
            <button
              type="button"
              className="rounded-control border border-warning/40 bg-warning/10 px-4 py-2 text-sm font-medium text-warning hover:bg-warning/10 focus-visible:outline-2 focus-visible:outline-amber-700 disabled:opacity-60"
              data-testid="puzzle-give-up"
              onClick={() => void showSolution()}
              disabled={locked}
            >
              Show solution
            </button>
            <button
              type="button"
              className="rounded-control border border-line bg-card px-4 py-2 text-sm font-medium text-primary hover:bg-raised focus-visible:outline-2 focus-visible:outline-accent"
              disabled={hintPending || phase === "waiting_engine"}
              data-testid="puzzle-next"
              onClick={() => loadFollowing()}
            >
              Next puzzle
            </button>
          </div>

          {!browsing && hint && (
            <p className="mt-4 rounded-control border border-move-good/40 bg-move-good/10 p-3 text-sm text-move-good" data-testid="puzzle-hint-text">
              {hint}
            </p>
          )}
          {remainingHints === 0 && (
            <p className="mt-2 text-sm text-warning" data-testid="puzzle-hint-exhausted">
              No more hints for this move.
            </p>
          )}
          {status && (
            <p className="mt-3 text-sm text-muted" data-testid="puzzle-status">
              {status}
            </p>
          )}
          {loading && <ChessLoader label="Loading puzzles…"/>}
          {(hintPending || phase === "waiting_engine") && <ChessLoader label={hintPending ? "Getting hint…" : "Checking your move…"}/>}
          {loadError && (
            <p role="alert" className="mt-3 text-sm text-error" data-testid="puzzle-error">
              {loadError}
            </p>
          )}


        </div>
      </section>
    </>
  );
}
