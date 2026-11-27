import { spawn } from "node:child_process";
import { isAbsolute } from "node:path";
import { Chess } from "chess.js";
import { describe, expect, it } from "vitest";
import { winProbability } from "../lib/win-probability";
import { debugCatalog } from "./puzzles";

type EngineScore = { cp: number } | { mate: number };
type EngineLine = { move: string; score: EngineScore };

function analyzeWithStockfish(fen: string, requireMultiPv = true): Promise<EngineLine[]> {
  const enginePath = process.env.STOCKFISH_PATH;
  if (!enginePath || !isAbsolute(enginePath)) {
    throw new Error("STOCKFISH_PATH must be set to an absolute Stockfish binary path");
  }

  return new Promise((resolve, reject) => {
    const engine = spawn(enginePath, [], { stdio: ["pipe", "pipe", "pipe"] });
    const lines: EngineLine[] = [];
    let stdoutBuffer = "";
    let stderrBuffer = "";
    let settled = false;
    const timer = setTimeout(() => finish(new Error("Stockfish depth-20 search timed out")), 60_000);

    function finish(error?: Error): void {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      engine.kill();
      if (error) reject(error);
      else resolve(lines);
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
          engine.stdin.write("setoption name Threads value 1\nsetoption name MultiPV value 3\nisready\n");
        }
        if (line === "readyok") engine.stdin.write(`position fen ${fen}\ngo depth 20\n`);
        const match = line.match(/\bdepth 20\b.*?\bmultipv (\d+)\b.*?\bscore (cp|mate) (-?\d+)\b.*?\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/);
        if (match) {
          const multipv = Number(match[1]);
          const score: EngineScore = match[2] === "cp" ? { cp: Number(match[3]) } : { mate: Number(match[3]) };
          lines[multipv - 1] = { move: match[4], score };
        }
        if (line.startsWith("bestmove ")) {
          if (!lines[0] || (requireMultiPv && lines.length < 3)) {
            finish(new Error(`Stockfish returned too few MultiPV lines: ${stderrBuffer}`));
          }
          else finish();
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

    for (const item of catalog) {
      const initialLines = await analyzeWithStockfish(item.fen);
      if (!initialLines[0] || !initialLines[1] || !initialLines[2]) {
        throw new Error(`${item.id} did not return three MultiPV lines`);
      }
      if (item.verification_status !== "verified") continue;

      const board = new Chess(item.fen);
      const solverMoves = item.solution.solver_moves;
      for (let index = 0; index < solverMoves.length; index += 1) {
        const lines = await analyzeWithStockfish(board.fen());
        const best = lines[0];
        const runnerUp = lines[1];
        if (!best || !runnerUp || !lines[2]) {
          throw new Error(`${item.id} solver ply ${index + 1} did not return three MultiPV lines`);
        }

        const whiteToMove = board.turn() === "w";
        const bestIsForcedMate = "mate" in best.score && best.score.mate > 0;
        const runnerUpIsForcedMate = "mate" in runnerUp.score && runnerUp.score.mate > 0;
        const bestProbability = moverWinProbability(best.score, whiteToMove);
        const runnerUpProbability = moverWinProbability(runnerUp.score, whiteToMove);
        const isWinning = bestIsForcedMate || bestProbability >= 70;
        const hasUniqueBestLine =
          bestProbability - runnerUpProbability >= 15 || (bestIsForcedMate && !runnerUpIsForcedMate);

        expect(best.move, `${item.theme} ${item.id} solver ply ${index + 1}`).toBe(solverMoves[index]);
        expect(isWinning && hasUniqueBestLine, `${item.theme} ${item.id} solver ply ${index + 1} must meet D9`).toBe(true);

        board.move({ from: best.move.slice(0, 2), to: best.move.slice(2, 4), promotion: best.move.slice(4) || undefined });
        const opponentReply = item.solution.engine_replies[best.move];
        if (opponentReply) {
          const defenceLines = await analyzeWithStockfish(board.fen(), false);
          expect(defenceLines[0]?.move, `${item.theme} ${item.id} opponent reply after ${best.move}`).toBe(opponentReply);
          board.move({ from: opponentReply.slice(0, 2), to: opponentReply.slice(2, 4), promotion: opponentReply.slice(4) || undefined });
        }
      }
    }
  }, 120_000);
});
