"use client";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../api/client";
import type { components } from "../api/schema";

type Game = components["schemas"]["Game"];

const cards = [
  ["Games", "/games", "Review games and engine analysis."],
  ["Puzzles", "/puzzles", "Practice verified positions."],
  ["Learning", "/learning", "See themes and progress over time."],
] as const;

export default function HomePage() {
  const [games, setGames] = useState<Game[]>([]);
  const [listError, setListError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [userColor, setUserColor] = useState<"white" | "black" | "unknown">("unknown");
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadedGame, setUploadedGame] = useState<Game | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const loadGames = useCallback(() => {
    api<components["schemas"]["GamePage"]>("/api/v1/games")
      .then((page) => { setGames(page.items); setListError(""); })
      .catch((cause) => setListError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : "Games could not be loaded."));
  }, []);

  useEffect(() => { loadGames(); }, [loadGames]);

  async function onUpload(event: FormEvent) {
    event.preventDefault();
    setUploadError("");
    setUploadedGame(null);
    if (!file) {
      setUploadError("Choose a PGN file.");
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("user_color", userColor);
      const game = await api<Game>("/api/v1/games/upload", { method: "POST", body: form });
      setUploadedGame(game);
      setFile(null);
      if (inputRef.current) inputRef.current.value = "";
      loadGames();
    } catch (cause) {
      setUploadError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : cause instanceof Error ? cause.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  }

  function onDrop(event: React.DragEvent) {
    event.preventDefault();
    setDragActive(false);
    const dropped = event.dataTransfer.files?.[0];
    if (dropped) setFile(dropped);
  }

  return (
    <>
      <p className="text-xs font-bold tracking-[.18em] text-blue-700">YOUR CHESS WORKSPACE</p>
      <h1 className="mt-3 text-5xl font-bold">Play. Learn. Improve.</h1>
      <p className="mt-4 text-slate-600">Review games, practice puzzles, and track your progress.</p>

      <section aria-labelledby="upload-heading" className="mt-12 rounded-2xl border border-slate-200 bg-white p-7 shadow-sm">
        <h2 id="upload-heading" className="text-xl font-semibold">Upload a game</h2>
        <p className="mt-2 text-sm text-slate-600">Drop a .pgn file or choose one. One game per file, up to 256 KB.</p>
        <form className="mt-5 grid gap-4" onSubmit={onUpload}>
          <div
            className={`rounded-xl border-2 border-dashed p-6 text-center ${dragActive ? "border-blue-500 bg-blue-50" : "border-slate-300"}`}
            onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
          >
            <label className="cursor-pointer text-sm font-medium text-blue-700">
              Choose PGN file
              <input
                ref={inputRef}
                className="sr-only"
                type="file"
                accept=".pgn,application/x-chess-pgn,text/plain"
                data-testid="upload-file"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
              />
            </label>
            <p className="mt-2 text-sm text-slate-600" data-testid="upload-filename">
              {file ? file.name : "or drag and drop here"}
            </p>
          </div>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium">I played</legend>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2">
                <input type="radio" name="user_color" value="white" checked={userColor === "white"} onChange={() => setUserColor("white")} />
                White
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="user_color" value="black" checked={userColor === "black"} onChange={() => setUserColor("black")} />
                Black
              </label>
              <label className="flex items-center gap-2">
                <input type="radio" name="user_color" value="unknown" checked={userColor === "unknown"} onChange={() => setUserColor("unknown")} />
                Not sure
              </label>
            </div>
          </fieldset>
          {uploadError && <p role="alert" className="text-sm text-red-700" data-testid="upload-error">{uploadError}</p>}
          {uploadedGame && (
            <p className="text-sm text-green-800" data-testid="upload-success">
              Uploaded. <Link className="underline" href={`/games/${uploadedGame.id}`}>Open replay</Link>
            </p>
          )}
          <button
            className="justify-self-start rounded bg-blue-700 px-5 py-3 font-semibold text-white disabled:opacity-60"
            type="submit"
            disabled={uploading}
            data-testid="upload-submit"
          >
            {uploading ? "Uploading…" : "Upload"}
          </button>
        </form>
      </section>

      <section aria-labelledby="recent-heading" className="mt-10">
        <h2 id="recent-heading" className="text-2xl font-semibold">Recent games</h2>
        {listError && <p role="alert" className="mt-3 text-sm text-red-700">{listError}</p>}
        <ul className="mt-4 grid gap-4" data-testid="recent-games">
          {games.map((game) => (
            <li key={game.id} className="rounded-xl border border-slate-200 bg-white p-5">
              <Link className="font-semibold text-blue-700 hover:underline" href={`/games/${game.id}`}>
                {game.players.white} vs {game.players.black}
              </Link>
              <p className="text-sm text-slate-500">{game.event ?? "Upload"} · {game.result ?? "—"}</p>
            </li>
          ))}
          {!listError && games.length === 0 && <li className="text-slate-600">No games yet.</li>}
        </ul>
      </section>

      <section aria-labelledby="historical-heading" className="mt-10 rounded-2xl border border-slate-200 bg-white p-7">
        <h2 id="historical-heading" className="text-xl font-semibold">Historical search</h2>
        <p className="mt-2 text-sm text-slate-600">Find famous games by player name. Coming soon.</p>
        <label className="mt-4 grid max-w-md gap-1 text-sm font-medium">
          Player name
          <input className="rounded border border-slate-300 p-3" type="search" placeholder="e.g. Morphy" disabled data-testid="historical-placeholder" />
        </label>
      </section>

      <section className="mt-12 grid gap-5 md:grid-cols-3">
        {cards.map(([title, href, description]) => (
          <Link className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm hover:border-blue-300" key={href} href={href}>
            <h2 className="text-xl font-semibold">{title}</h2>
            <p className="mt-3 text-slate-600">{description}</p>
          </Link>
        ))}
      </section>
    </>
  );
}
