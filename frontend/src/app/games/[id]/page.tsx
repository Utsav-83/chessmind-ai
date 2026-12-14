"use client";
import {ChessLoader} from "../../../components/ChessLoader";
import {mockedDomains} from "../../../mocks/config";
import {reviewBatch} from "../../../components/puzzles/evaluate";
import {describe,respond} from "../../../components/analysis/review";
import { gameTitle } from "../../../lib/playable-games";
import { ReplayBoard } from "../../../components/analysis/ReplayBoard";
import { useParams } from "next/navigation";
import { KeyboardEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ApiError, api } from "../../../api/client";
import type { components } from "../../../api/schema";
import { AnalysisReport, LabelBadge } from "../../../components/analysis/AnalysisReport";
import { EvalGraph } from "../../../components/analysis/EvalGraph";
import { MoveTutor } from "../../../components/coach/MoveTutor";
import { CoachPanel } from "../../../components/coach/CoachPanel";
import { ExplanationPanel } from "../../../components/explanations/ExplanationPanel";

type Game = components["schemas"]["Game"];
type GameMove = components["schemas"]["Move"];
type Job = components["schemas"]["Job"];
type PositionAnalysis = components["schemas"]["PositionAnalysis"];
type MoveRow = { moveNumber: number; white: GameMove | null; black: GameMove | null };

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

export default function GameDetailPage() {
  const params = useParams<{ id: string }>();
  return <GameReplay key={params.id} id={params.id} />;
}

function GameReplay({ id }: { id: string }) {
  const local=mockedDomains.includes("analysis");
  const [arrows,setArrows]=useState(false);
  useEffect(()=>{try{setArrows(sessionStorage.getItem("game.arrows:"+id)==="yes");}catch{ /* Page state still works. */ }},[id]);
  function toggleArrows(enabled:boolean){
    setArrows(enabled);setHintPly(null);
    try{sessionStorage.setItem("game.arrows:"+id,enabled?"yes":"no");}catch{ /* Optional. */ }
  }
  const [progress,setProgress]=useState(0);
  const [hintPly, setHintPly] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [ply, setPly] = useState(0);

  const [job, setJob] = useState<Job | null>(null);
  const [jobError, setJobError] = useState("");
  const [positions, setPositions] = useState<PositionAnalysis[]>([]);
  const [reportReady, setReportReady] = useState(false);
  const [starting, setStarting] = useState(false);
  const [generateState, setGenerateState] = useState("");
  const [generating, setGenerating] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api<Game>(`/api/v1/games/${id}`)
      .then((value) => {
        if (!active) return;
        setGame(value);
        setPly(value.moves?.length ?? 0);
        setError("");
      })
      .catch((cause) => {
        if (!active) return;
        setError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : cause instanceof Error ? cause.message : "Game could not be loaded.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  const loadReport = useCallback(async () => {
    try {
      const list = await api<PositionAnalysis[]>(`/api/v1/games/${id}/analysis`);
      setPositions(list);
      setReportReady(list.length > 0);
      if (list.length > 0) {
        const critical = list.find((item) => item.is_critical);
        setPly(critical?.ply ?? list[list.length - 1].ply);
      }
    } catch {
      setPositions([]);
      setReportReady(false);
    }
  }, [id]);

  const cacheKey="chessmind.report.v2:"+id;
  useEffect(() => {
    if(!local){void loadReport();return;}
    if(!game?.moves?.length)return;
    try{
      const rows:PositionAnalysis[]=JSON.parse(sessionStorage.getItem(cacheKey)??"[]");
      if(rows.length===game.moves.length&&rows.every((row,i)=>row.played_move===game.moves![i].uci&&row.fen.split(" ").slice(0,3).join(" ")===game.moves![i].fen_before.split(" ").slice(0,3).join(" "))){
        setPositions(rows);setReportReady(true);
      }
    }catch{setJobError("Could not restore this report. Start a fresh analysis.");}
  }, [loadReport,local,game,cacheKey]);

  useEffect(() => {
    if (!job || job.status === "completed" || job.status === "failed" || job.status === "cancelled") return;
    const timer = setInterval(() => {
      api<Job>(`/api/v1/analysis-jobs/${job.id}`)
        .then((next) => {
          setJob(next);
          if (next.status === "completed") void loadReport();
          if (next.status === "failed") setJobError(next.error ?? "Analysis failed.");
          if (next.status === "cancelled") setJobError("Analysis cancelled.");
        })
        .catch(() => setJobError("Job status could not be loaded."));
    }, 250);
    return () => clearInterval(timer);
  }, [job, loadReport]);

  async function startAnalysis() {
    setStarting(true);
    setJobError("");
    try {
      if(local){
        setProgress(0);
        const all:PositionAnalysis[]=[];
        const uci=moves.map(m=>m.uci);
        for(let i=0;i<moves.length;i+=16){
          const batch=await reviewBatch(moves[0].fen_before,uci,i);
          if(batch.length!==Math.min(16,moves.length-i))throw Error("Incomplete engine result");
          all.push(...batch.map(row=>({...row,id:crypto.randomUUID(),game_id:id})));
          setProgress(all.length);
        }
        setPositions(all);setReportReady(true);
        setPly([...all].sort((a,b)=>(b.eval_loss??0)-(a.eval_loss??0))[0]?.ply??0);
        try{sessionStorage.setItem(cacheKey,JSON.stringify(all));}catch{setJobError("Report is available until you leave. Browser storage is full.");}
        return;
      }
      const created = await api<Job>(`/api/v1/games/${id}/analysis`, { method: "POST", body: JSON.stringify({ depth: 16, multipv: 1 }) });
      setJob(created);
      setReportReady(false);
    } catch (cause) {
      setJobError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : "Analysis could not be started.");
    } finally {
      setStarting(false);
    }
  }

  async function generatePuzzles() {
    if (generating) return;
    setGenerating(true);
    setGenerateState("");
    try {
      const created = await api<components["schemas"]["PuzzleGeneration"]>(`/api/v1/games/${id}/puzzles/generate`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      setGenerateState(`Puzzle generation accepted (${created.candidate_count} candidates, ${created.jobs.length} jobs).`);
    } catch (cause) {
      setGenerateState(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : "Generate failed.");
    } finally {
      setGenerating(false);
    }
  }

  async function retryAnalysis() {
    if (!job) return startAnalysis();
    setJobError("");
    try {
      const retried = await api<Job>(`/api/v1/analysis-jobs/${job.id}/retry`, { method: "POST" });
      setJob(retried);
    } catch (cause) {
      setJobError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : "Retry failed.");
    }
  }

  const moves = useMemo(() => game?.moves ?? [], [game]);
  const moveRows = useMemo(() => {
    const rows = new Map<number, MoveRow>();
    for (const move of moves) {
      const fenParts = move.fen_before.split(" ");
      const moveNumber = Number(fenParts[5]) || 1;
      const side = fenParts[1] === "b" ? "black" : "white";
      const row = rows.get(moveNumber) ?? { moveNumber, white: null, black: null };
      row[side] = move;
      rows.set(moveNumber, row);
    }
    return [...rows.values()];
  }, [moves]);
  const fen = useMemo(() => {
    if (moves.length === 0) return START_FEN;
    if (ply <= 0) return moves[0].fen_before;
    return moves[Math.min(ply, moves.length) - 1].fen_after;
  }, [moves, ply]);

  const selectedPosition = useMemo(
    () => positions.find((item) => item.ply === ply),
    [positions, ply],
  );


  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (moves.length === 0) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setPly((value) => Math.max(0, value - 1));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setPly((value) => Math.min(moves.length, value + 1));
    } else if (event.key === "Home") {
      event.preventDefault();
      setPly(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setPly(moves.length);
    }
  }

  if (loading) return <ChessLoader label="Loading game…"/>;
  if (error) return <p role="alert" className="text-error" data-testid="game-error">{error}</p>;
  if (!game) return <p role="alert" className="text-error">Game not found.</p>;

  const running = job?.status === "queued" || job?.status === "running";

  return (
    <>
      <h1 className="text-3xl font-bold">{gameTitle(game.players)}</h1>
      <p className="mt-2 text-muted">
        {game.event ?? "Uploaded game"}
        {game.result ? ` · ${game.result}` : ""}
        {game.played_at ? ` · ${game.played_at}` : ""}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        {!reportReady && !running && (
          <button
            type="button"
            className="rounded-control bg-accent px-4 py-2 text-sm font-semibold text-accent-text hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-60"
            data-testid="start-analysis"
            disabled={starting}
            onClick={() => void startAnalysis()}
          >
            {starting ? "Starting…" : "Start analysis"}
          </button>
        )}
        {starting && !running && <div data-testid="analysis-progress"><ChessLoader label={local?"Stockfish · "+progress+" of "+moves.length+" moves checked":"Starting analysis…"} completed={progress} total={moves.length}/></div>}
        {generating && <ChessLoader label="Generating puzzles…"/>}
      {running && (
          <div data-testid="analysis-progress">
            <progress max={1} value={job?.progress ?? 0} className="h-2 w-40" />
            <ChessLoader label="Analyzing game…" completed={job?.progress} total={1}/>
          </div>
        )}
        {jobError && (
          <div className="flex items-center gap-3" data-testid="analysis-failure">
            <p role="alert" className="text-sm text-error">{jobError}</p>
            <button
              type="button"
              className="rounded border border-error/40 px-3 py-1 text-sm text-error hover:bg-error/10"
              data-testid="retry-analysis"
              onClick={() => void retryAnalysis()}
            >
              Retry
            </button>
          </div>
        )}
        {reportReady && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="rounded-control border border-success/40 bg-success/10 px-4 py-2 text-sm font-semibold text-success hover:bg-success/10 focus-visible:outline-2 focus-visible:outline-emerald-700 disabled:opacity-60"
              data-testid="generate-puzzles"
              disabled={generating}
              onClick={() => void generatePuzzles()}
            >
              {generating ? "Generating…" : "Generate puzzles from this game"}
            </button>
            {generateState && (
              <p className="text-sm text-muted" data-testid="generate-puzzles-status" role="status">
                {generateState}
              </p>
            )}
          </div>
        )}
      </div>

      <div
        className="mt-8 grid items-start gap-6 md:grid-cols-[1.2fr_1fr]"
        data-testid="replay-controls"
        tabIndex={0}
        role="group"
        aria-label="Game replay. Use Left and Right arrow keys to step plies, Home and End to jump."
        onKeyDown={onKeyDown}
      >
        <div className="min-w-0">
          <ReplayBoard
            key={ply}
            arrows={arrows} toggleArrows={toggleArrows}
            nextPosition={local?positions.find(p=>p.ply===ply+1):undefined}
            fen={fen}
            position={selectedPosition}
            recordedMove={moves[ply - 1]?.uci}
            flipped={flipped}
            onFlip={() => setFlipped(!flipped)}
            suggestion={hintPly === ply ? positions.find(item => item.ply === ply + 1)?.best_move ?? undefined : undefined}
            onBefore={ply > 0 ? () => {
              setHintPly(ply - 1);
              setPly(ply - 1);
            } : undefined}
          />
          <div className="mt-3 flex items-center justify-between gap-2 text-sm">
            <button className="rounded-control border px-3 py-2 disabled:opacity-40" disabled={!ply} onClick={() => setPly(ply - 1)}>← Previous</button>
            <span>Ply {ply} of {moves.length}</span>
            <button className="rounded-control border px-3 py-2 disabled:opacity-40" disabled={ply >= moves.length} onClick={() => setPly(ply + 1)}>Next →</button>
          </div>
        </div>

        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Moves</h2>
          {moves.length === 0 && <p className="mt-3 text-muted">No moves in this game.</p>}
          <div className="mt-3 max-h-[480px] overflow-y-auto rounded-card border border-line bg-card p-3">
            <table className="w-full table-fixed text-sm" aria-label="Move list">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th scope="col" className="w-12 px-2 py-2">Move</th>
                  <th scope="col" className="px-2 py-2">White</th>
                  <th scope="col" className="px-2 py-2">Black</th>
                </tr>
              </thead>
              <tbody>
                {moveRows.map((row) => (
                  <tr key={row.moveNumber} className="border-b border-line last:border-0">
                    <th scope="row" className="px-2 py-1 text-left font-medium text-muted">
                      {row.moveNumber}{row.white || !row.black ? "." : "..."}
                    </th>
                    {(["white", "black"] as const).map((side) => {
                      const move = row[side];
                      const position = move && positions.find((item) => item.ply === move.ply);
                      return (
                        <td key={side} className="px-1 py-1">
                          {move && (
                            <>
                              <button
                                type="button"
                                className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left focus-visible:outline-2 focus-visible:outline-accent ${ply === move.ply ? "bg-accent/20 font-semibold text-move-best" : "text-muted hover:bg-raised"}`}
                                aria-current={ply === move.ply ? "true" : undefined}
                                data-ply={move.ply}
                                aria-label={move.san}
                                onClick={() => setPly(move.ply)}
                              >
                                <span>{move.san}</span>
                              </button>
                              {position && <LabelBadge label={position.label} aria-hidden="true" />}
                            </>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-xs text-muted">Focus this area and use ← → to step, Home / End to jump.</p>
        </div>
      </div>

      {moves.length > 0 && <MoveTutor positions={positions} move={moves.find(m=>m.ply===ply)}/>}

      {reportReady && positions.length > 0 && (
        <div className="mt-8 grid gap-6">
          <EvalGraph positions={positions} selectedPly={ply} onSelectPly={setPly} />
          <AnalysisReport positions={positions} job={job} selectedPly={ply} onSelectPly={setPly} />
          {local?<ReportQuestions positions={positions} ply={ply} jump={setPly}/>:<div className="grid gap-6 lg:grid-cols-2">
            <ExplanationPanel gameId={id} positions={positions} selectedPly={ply} onSelectPly={setPly} />
            <CoachPanel gameId={id} positions={positions} onSelectPly={setPly} />
          </div>}
        </div>
      )}
    </>
  );
}

function ReportQuestions({positions,ply,jump}:{positions:PositionAnalysis[];ply:number;jump:(n:number)=>void}){
  const selected=positions.find(p=>p.ply===ply);
  const [q,setQ]=useState("");
  const [reply,setReply]=useState<ReturnType<typeof respond>>();
  return <section data-testid="explanation-panel" className="rounded-card border border-line bg-card p-5 space-y-3">
    <h2 className="text-lg font-semibold">Coaching interpretation</h2>
    <p data-testid="explanation-detail">{selected?describe(selected):"Select a move for a Stockfish explanation."}</p>
    <h2 className="text-lg font-semibold">Game coach</h2>
    <p className="text-sm text-muted">Ask about mistakes by color, a move number or the biggest swing.</p>
    <form className="flex gap-2" onSubmit={e=>{e.preventDefault();setReply(respond(positions,q,ply));}}>
      <input aria-label="Coach question" className="min-w-0 flex-1 rounded-control bg-raised p-3" value={q} onChange={e=>setQ(e.target.value)}/>
      <button data-testid="coach-ask" disabled={!q.trim()}>Ask</button>
    </form>
    {reply&&<div role="status"><p data-testid={!reply.text.startsWith("Missing:")?"coach-answer":"coach-insufficient"}>{reply.text}</p>{reply.ply&&<button data-testid={"coach-reference-"+reply.ply} className="text-accent" onClick={()=>jump(reply.ply!)}>Show move {Math.ceil(reply.ply/2)}</button>}</div>}
  </section>;
}
