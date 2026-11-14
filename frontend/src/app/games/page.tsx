"use client";
import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
export default function GamesPage() { const [games, setGames] = useState<components["schemas"]["Game"][]>([]); const [error, setError] = useState(""); useEffect(() => { api<components["schemas"]["GamePage"]>("/api/v1/games").then((page) => setGames(page.items)).catch(() => setError("Games could not be loaded.")); }, []); return <><h1 className="text-4xl font-bold">Games</h1>{error && <p role="alert">{error}</p>}<ul className="mt-8 grid gap-4">{games.map((game) => <li key={game.id} className="rounded-xl border bg-white p-5">{game.players.white} vs {game.players.black}<p className="text-sm text-slate-500">{game.event} · {game.result}</p></li>)}</ul></>; }
