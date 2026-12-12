"use server";

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { headers } from "next/headers";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
import { mockedDomains } from "../../mocks/config";

export type EngineLine = {
  score: components["schemas"]["Evaluation"];
  san: string;
  move: string;
};

// Use the project's python-chess installation for legal position checks and UCI.
const analyze = `
import chess, chess.engine, json, os, sys
board = chess.Board(sys.argv[1])
if not board.is_valid() or board.is_game_over():
    sys.exit(1)
lines = []
with chess.engine.SimpleEngine.popen_uci(os.environ["STOCKFISH_PATH"], timeout=4) as engine:
    for info in engine.analyse(board, chess.engine.Limit(depth=14, time=0.45), multipv=2):
        pv = info["pv"][:6]
        score = info["score"].white()
        value = {"mate_in": score.mate()} if score.is_mate() else {"cp": score.score()}
        lines.append({"score": {"perspective":"white", **value},
                      "san": board.variation_san(pv), "move": pv[0].uci()})
print(json.dumps(lines))
`;

let active = 0;

export async function evaluatePosition(fen: string): Promise<EngineLine[]> {
  if (!process.env.STOCKFISH_PATH || typeof fen !== "string" || fen.length > 100 ||
      !/^[prnbqkPRNBQK1-8/]+ [wb] [KQkq-]+ (?:[a-h][36]|-) [0-9]{1,4} [0-9]{1,5}$/.test(fen)) return [];
  const request = await headers();
  if (mockedDomains.includes("auth")) {
    if (process.env.NODE_ENV !== "development" ||
        !/^(localhost|127[.]0[.]0[.]1)(:[0-9]+)?$/.test(request.get("host") ?? "")) return [];
  } else {
    await api("/api/v1/auth/me", { headers: { cookie: request.get("cookie") ?? "" }, cache: "no-store" });
  }
  if (active >= 2) return [];
  active++;
  try {
    const { stdout } = await promisify(execFile)("python", ["-c", analyze, fen], {
      timeout: 8000, maxBuffer: 65536, windowsHide: true,
    });
    return JSON.parse(stdout) as EngineLine[];
  } catch {
    return [];
  } finally {
    active--;
  }
}
