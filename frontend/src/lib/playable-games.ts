import { Chess } from "chess.js";
import type { components } from "../api/schema";

type Game = components["schemas"]["Game"];

export function playableGames(games: Game[]) {
  return games.flatMap(game => {
    try {
      const board = new Chess();
      board.loadPgn(game.pgn_text);
      const count = Math.ceil(board.history().length / 2);
      return count ? [{ ...game, moveCount: count }] : [];
    } catch {
      // A broken record should not prevent the other games from opening.
      return [];
    }
  });
}

export function gameTitle(players: Game["players"]) {
  const player = (side: "white" | "black") => {
    const rating = players[side + "_elo"];
    return rating ? players[side] + " (" + rating + ")" : players[side];
  };
  return player("white") + " vs " + player("black");
}
