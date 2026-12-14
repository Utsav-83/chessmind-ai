"use client";
import {ChessLoader} from "../../components/ChessLoader";
import { gameTitle, playableGames } from "../../lib/playable-games";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, api } from "../../api/client";
import type { components } from "../../api/schema";

export default function GamesPage() {
  const [games, setGames] = useState<ReturnType<typeof playableGames> | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<components["schemas"]["GamePage"]>("/api/v1/games")
      .then((page) => setGames(playableGames(page.items)))
      .catch((cause) => {
        setError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : "Games could not be loaded.");
      });
  }, []);

  return (
    <>
      <header className="flex items-center justify-between gap-4">
        <h1>Games</h1>
        <Link className="primary-link" href="/#upload-heading">Upload a game</Link>
      </header>
      {error && <p role="alert" className="mt-4 text-error">{error}</p>}
      <ul className="game-list mt-6 rounded-card border border-line bg-card p-3">
        {games?.map((game) => (
          <li key={game.id} className="rounded-card border border-line bg-card p-5">
            <Link className="font-semibold text-move-best hover:underline" href={`/games/${game.id}`}>
              {gameTitle(game.players)}
            </Link>
            <p className="text-sm text-muted">{game.event ?? "Upload"} · {game.result ?? "—"} · {game.moveCount} {game.moveCount === 1 ? "move" : "moves"}</p>
          </li>
        ))}
        {!error && !games && <li><ChessLoader label="Loading games…"/></li>}
        {!error && games?.length === 0 && <li className="text-muted">No games yet.</li>}
      </ul>
    </>
  );
}
