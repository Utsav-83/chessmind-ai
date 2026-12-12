import { expect, it } from "vitest";
import { playableGames } from "../lib/playable-games";
import { practiceGames } from "./practice";
import { extractMoves } from "./pgn-rules";

it("FR-02 practice games replay fully from both sources", () => {
  expect(new Set(practiceGames.map(game => game.source_name))).toEqual(new Set(["Lichess", "Chess.com"]));
  expect(new Set(practiceGames.map(game => game.pgn_text)).size).toBe(practiceGames.length);
  for (const game of practiceGames) {
    expect(extractMoves(game.pgn_text).length).toBeGreaterThanOrEqual(40);
  }
});

it("FR-03 ignores empty and illegal games but keeps short uploads", () => {
  const records = ["*", "1. e4 e5 2. Ke3", "1. e4 e5"].map(pgn_text => ({ ...practiceGames[0], pgn_text }));
  expect(playableGames(records).map(game => game.moveCount)).toEqual([1]);
  expect(playableGames(practiceGames)).toHaveLength(practiceGames.length);
});

it("FR-03 keeps both original player names and game-time ratings for the selected games", () => {
  expect(practiceGames).toHaveLength(12);
  for (const { players, pgn_text, user_color, source_name } of practiceGames) {
    expect(players[user_color!]).toBe(source_name === "Lichess" ? "MR_D3VIL" : "Utsav_8391");
    for (const side of ["White", "Black"]) {
      const key = side.toLowerCase();
      expect(players[key]).not.toMatch(/^(You|Opponent \d+)$/);
      expect(players[key + "_elo"]).toMatch(/^\d+$/);
      expect(pgn_text).toContain('[' + side + ' "' + players[key] + '"]');
      expect(pgn_text).toContain('[' + side + 'Elo "' + players[key + "_elo"] + '"]');
    }
  }
});
