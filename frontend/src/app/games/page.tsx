"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ApiError, api } from "../../api/client";
import type { components } from "../../api/schema";

export default function GamesPage() {
  const [games, setGames] = useState<components["schemas"]["Game"][]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api<components["schemas"]["GamePage"]>("/api/v1/games")
      .then((page) => setGames(page.items))
      .catch((cause) => {
        setError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : "Games could not be loaded.");
      });
  }, []);

  return (
    <>
      <h1 className="text-4xl font-bold">Games</h1>
      {error && <p role="alert" className="mt-4 text-red-700">{error}</p>}
      <ul className="mt-8 grid gap-4">
        {games.map((game) => (
          <li key={game.id} className="rounded-xl border border-slate-200 bg-white p-5">
            <Link className="font-semibold text-blue-700 hover:underline" href={`/games/${game.id}`}>
              {game.players.white} vs {game.players.black}
            </Link>
            <p className="text-sm text-slate-500">{game.event ?? "Upload"} · {game.result ?? "—"}</p>
          </li>
        ))}
        {!error && games.length === 0 && <li className="text-slate-600">No games yet.</li>}
      </ul>
    </>
  );
}
