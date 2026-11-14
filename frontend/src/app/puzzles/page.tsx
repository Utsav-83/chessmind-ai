"use client";
import { useEffect, useState } from "react";
import { api } from "../../api/client";
import type { components } from "../../api/schema";
export default function PuzzlesPage() { const [puzzle, setPuzzle] = useState<components["schemas"]["Puzzle"] | null>(null); useEffect(() => { api<components["schemas"]["Puzzle"]>("/api/v1/puzzles/next").then(setPuzzle).catch(() => setPuzzle(null)); }, []); return <><h1 className="text-4xl font-bold">Puzzles</h1><section className="mt-8 rounded-xl border bg-white p-6"><p>Find the best move</p><p className="mt-2 text-slate-600">{puzzle ? `${puzzle.theme.replaceAll("_", " ")} · ${puzzle.difficulty}` : "Puzzle unavailable."}</p></section></>; }
