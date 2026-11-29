import { spawn } from "node:child_process";
import { isAbsolute } from "node:path";
import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { winProbability } from "../lib/win-probability";
import { debugCatalog } from "./puzzles";

type EngineScore = { cp: number } | { mate: number };
type EngineLine = { move: string; score: EngineScore };

interface D9Failure {
  id: string;
  theme: string;
  step: string;
  expected: string;
  received: string;
}

/**
 * Analyze a position with Stockfish.
 * - Counts legal moves first with chess.js.
 * - Requests MultiPV = min(3, legalMoveCount).
 * - Requires exactly that many lines.
 * - On any error, records failure info and returns empty array (never throws).
 */
async function analyzeWithStockfish(
  fen: string,
  failures: D9Failure[],
  itemId: string,
  theme: string,
  step: string
): Promise<EngineLine[]> {
  const enginePath = process.env.STOCKFISH_PATH;
  if (!enginePath || !isAbsolute(enginePath)) {
    failures.push({
      id: itemId,
      theme,
      step,
      expected: "STOCKFISH_PATH env var",
      received: "missing or not absolute",
    });
    return [];
  }

  // Count legal moves in this position
  const board = new Chess(fen);
  const legalMoves = board.moves({ verbose: true });
  const legalMoveCount = legalMoves.length;

  // If no legal moves (checkmate/stalemate), record and return empty
  if (legalMoveCount === 0) {
    failures.push({
      id: itemId,
      theme,
      step,
      expected: "at least 1 legal move",
      received: "0 legal moves (terminal position)",
    });
    return [];
  }

  const multiPv = Math.min(3, legalMoveCount);

  return new Promise((resolve) => {
    const engine = spawn(enginePath, [], { stdio: ["pipe", "pipe", "pipe"] });
    const lines: EngineLine[] = [];
    let stdoutBuffer = "";
    let stderrBuffer = "";
    let settled = false;
    const timer = setTimeout(() => finish(), 60_000);

    function finish(error?: Error): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      engine.kill();
      if (error) {
        failures.push({
          id: itemId,
          theme,
          step,
          expected: `${multiPv} MultiPV lines`,
          received: `error: ${error.message}`,
        });
      } else if (lines.length < multiPv) {
        failures.push({
          id: itemId,
          theme,
          step,
          expected: `${multiPv} MultiPV lines (legal moves: ${legalMoveCount})`,
          received: `${lines.length} lines: ${stderrBuffer || "no stderr"}`,
        });
      }
      resolve(lines);
    }

    engine.on("error", (error) => finish(error));
    engine.stderr.setEncoding("utf8");
    engine.stderr.on("data", (chunk: string) => { stderrBuffer += chunk; });
    engine.stdout.setEncoding("utf8");
    engine.stdout.on("data", (chunk: string) => {
      stdoutBuffer += chunk;
      const parsed = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = parsed.pop() ?? "";
      for (const line of parsed) {
        if (line === "uciok") {
          engine.stdin.write(`setoption name Threads value 1\nsetoption name MultiPV value ${multiPv}\nisready\n`);
        }
        if (line === "readyok") engine.stdin.write(`position fen ${fen}\ngo depth 20\n`);
        const match = line.match(/\bdepth 20\b.*?\bmultipv (\d+)\b.*?\bscore (cp|mate) (-?\d+)\b.*?\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
        if (match) {
          const multipv = Number(match[1]);
          const score: EngineScore = match[2] === "cp" ? { cp: Number(match[3]) } : { mate: Number(match[3]) };
          lines[multipv - 1] = { move: match[4], score };
        }
        if (line.startsWith("bestmove ")) {
          finish();
        }
      }
    });

    engine.stdin.write("uci\n");
  });
}

function moverWinProbability(score: EngineScore, whiteToMove: boolean): number {
  const whiteEvaluation = "mate" in score
    ? { perspective: "white" as const, mate_in: whiteToMove ? score.mate : -score.mate }
    : { perspective: "white" as const, cp: whiteToMove ? score.cp : -score.cp };
  const whiteProbability = winProbability(whiteEvaluation);
  return whiteToMove ? whiteProbability : 100 - whiteProbability;
}

describe("FR-12 mock puzzle verification against D9", () => {
  it("checks every mock puzzle and requires verified entries to meet D9", async () => {
    const catalog = debugCatalog();
    const verified = catalog.filter((item) => item.verification_status === "verified");
    expect(verified.length).toBeGreaterThan(0);

    const failures: D9Failure[] = [];

    for (const item of catalog) {
      const initialLines = await analyzeWithStockfish(item.fen, failures, item.id, item.theme, "initial position");
      if (initialLines.length === 0) continue; // failure already recorded
      if (item.verification_status !== "verified") continue;

      const board = new Chess(item.fen);
      const solverMoves = item.solution.solver_moves;
      for (let index = 0; index < solverMoves.length; index += 1) {
        const lines = await analyzeWithStockfish(board.fen(), failures, item.id, item.theme, `solver ply ${index + 1}`);
        if (lines.length === 0) break; // failure already recorded

        const best = lines[0];
        const runnerUp = lines[1];

        const whiteToMove = board.turn() === "w";
        const bestIsForcedMate = "mate" in best.score && best.score.mate > 0;
        const runnerUpIsForcedMate = runnerUp && "mate" in runnerUp.score && runnerUp.score.mate > 0;
        const bestProbability = moverWinProbability(best.score, whiteToMove);
        const runnerUpProbability = runnerUp ? moverWinProbability(runnerUp.score, whiteToMove) : 0;
        const isWinning = bestIsForcedMate || bestProbability >= 70;

        // Margin rule: if only 1 legal move exists, margin rule is satisfied for this step.
        // Otherwise require best - runnerUp >= 15 or (best is forced mate and runnerUp is not).
        let hasUniqueBestLine = false;
        if (lines.length === 1) {
          // Only one legal move in this position - margin rule satisfied by definition
          hasUniqueBestLine = true;
        } else if (runnerUp) {
          hasUniqueBestLine =
            bestProbability - runnerUpProbability >= 15 || (bestIsForcedMate && !runnerUpIsForcedMate);
        }

        if (best.move !== solverMoves[index]) {
          failures.push({
            id: item.id,
            theme: item.theme,
            step: `solver ply ${index + 1}`,
            expected: solverMoves[index],
            received: best.move,
          });
        }
        if (!(isWinning && hasUniqueBestLine)) {
          failures.push({
            id: item.id,
            theme: item.theme,
            step: `solver ply ${index + 1} D9 check`,
            expected: "winning && unique best line (prob >= 70, diff >= 15, or only 1 legal move)",
            received: `bestProb=${bestProbability.toFixed(1)}, runnerUpProb=${runnerUpProbability.toFixed(1)}, isWinning=${isWinning}, unique=${hasUniqueBestLine}, lines=${lines.length}`,
          });
        }

        board.move({ from: best.move.slice(0, 2), to: best.move.slice(2, 4), promotion: best.move.slice(4) || undefined });
        const opponentReply = item.solution.engine_replies[best.move];
        if (opponentReply) {
          const defenceLines = await analyzeWithStockfish(board.fen(), failures, item.id, item.theme, `opponent reply after ${best.move}`);
          const defenceMove = defenceLines[0]?.move;
          if (defenceMove !== opponentReply) {
            failures.push({
              id: item.id,
              theme: item.theme,
              step: `opponent reply after ${best.move}`,
              expected: opponentReply,
              received: defenceMove ?? "none",
            });
          }
          if (defenceLines.length > 0) {
            board.move({ from: opponentReply.slice(0, 2), to: opponentReply.slice(2, 4), promotion: opponentReply.slice(4) || undefined });
          }
        }
      }
    }

    if (failures.length > 0) {
      const failureDetails = failures.map(
        (f) => `${f.theme} ${f.id} ${f.step}: expected ${f.expected}, received ${f.received}`
      ).join("\n");
      throw new Error(`D9 verification failed for ${failures.length} puzzle(s):\n${failureDetails}`);
    }
  }, 1_200_000);
});
