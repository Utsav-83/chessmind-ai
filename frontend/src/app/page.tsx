"use client";
import {ChessLoader} from "../components/ChessLoader";
import { UploadCloud, ArrowUpRight, History } from "lucide-react";
import { PieceSvg } from "../components/newui/board/pieces";
import { gameTitle, playableGames } from "../lib/playable-games";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ApiError, api } from "../api/client";
import type { components } from "../api/schema";

type Game = components["schemas"]["Game"];
type Candidate = components["schemas"]["Candidate"];

const cards = [
  ["Games", "/games", "Review games and engine analysis."],
  ["Player Insights", "/insights", "Explore your results and practice key moves."],
  ["Puzzles", "/puzzles", "Practice verified positions."],
  ["Learning", "/learning", "See themes and progress over time."],
] as const;

export default function HomePage() {
  const [games, setGames] = useState<ReturnType<typeof playableGames> | null>(null);
  const [listError, setListError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [userColor, setUserColor] = useState<"white" | "black" | "unknown">("unknown");
  const [uploadError, setUploadError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadedGame, setUploadedGame] = useState<Game | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Historical search state
  const [searchWhite, setSearchWhite] = useState("");
  const [searchBlack, setSearchBlack] = useState("");
  const [searchEvent, setSearchEvent] = useState("");
  const [searchYear, setSearchYear] = useState("");
  const [searchRound, setSearchRound] = useState("");
  const [searchResult, setSearchResult] = useState("");
  const [searchColor, setSearchColor] = useState<"white" | "black" | "">("");
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [searchError, setSearchError] = useState("");
  const [searching, setSearching] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<Candidate | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const [sourceUnavailable, setSourceUnavailable] = useState(false);
  const [importedGame, setImportedGame] = useState<Game | null>(null);

  const loadGames = useCallback(() => {
    api<components["schemas"]["GamePage"]>("/api/v1/games")
      .then((page) => { setGames(playableGames(page.items)); setListError(""); })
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

  async function onHistoricalSearch(event: FormEvent) {
    event.preventDefault();
    setSearchError("");
    setCandidates([]);
    setSelectedCandidate(null);
    setImportError("");
    setSourceUnavailable(false);

    if (!searchWhite.trim() || !searchBlack.trim()) {
      setSearchError("Both White and Black player names are required.");
      return;
    }

    setSearching(true);
    try {
      const response = await api<Candidate[]>("/api/v1/historical-games/search", {
        method: "POST",
        body: JSON.stringify({
          white: searchWhite,
          black: searchBlack,
          event: searchEvent || undefined,
          year: searchYear ? parseInt(searchYear, 10) : undefined,
          played_at: undefined,
          round: searchRound || undefined,
          result: searchResult || undefined,
          color: searchColor || undefined,
        }),
      });
      setCandidates(response);
      if (response.length === 0) {
        setSearchError("No matching games found.");
      } else if (response.length === 1) {
        setSelectedCandidate(response[0]);
      }
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "SOURCE_UNAVAILABLE") {
        setSourceUnavailable(true);
      } else {
        setSearchError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : cause instanceof Error ? cause.message : "Search failed.");
      }
    } finally {
      setSearching(false);
    }
  }

  async function onImport(candidate: Candidate) {
    setImportError("");
    setImporting(true);
    try {
      const game = await api<Game>(`/api/v1/historical-games/${candidate.id}/import`, { method: "POST" });
      setImporting(false);
      setImportedGame(game);
      loadGames();
      setSelectedCandidate(null);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "SOURCE_UNAVAILABLE") {
        setSourceUnavailable(true);
      } else {
        setImportError(cause instanceof ApiError ? `${cause.code}: ${cause.message}` : cause instanceof Error ? cause.message : "Import failed.");
      }
      setImporting(false);
    }
  }

  return (
    <>
      <header className="welcome">
        <div>
          <h1>Play. Learn. Improve.</h1>
          <p>Review games, practice puzzles, and track your progress.</p>
        </div>
        <div className="chess-art" aria-hidden>
          <PieceSvg piece="bR" /><PieceSvg piece="wN" /><PieceSvg piece="wP" />
        </div>
      </header>
      <div className="dashboard-grid">
      <section aria-labelledby="upload-heading" className="mt-12 rounded-card border border-line bg-card p-7 shadow-none">
        <h2 id="upload-heading" className="text-xl font-semibold"><UploadCloud aria-hidden />Upload a game</h2>
        <p className="mt-2 text-sm text-muted">Drop a .pgn file or choose one. One game per file, up to 256 KB.</p>
        <form className="mt-5 grid gap-4" onSubmit={onUpload}>
          <div
            className={`rounded-card border-2 border-dashed p-6 text-center ${dragActive ? "border-move-best/40 bg-accent/10" : "border-line"}`}
            onDragOver={(event) => { event.preventDefault(); setDragActive(true); }}
            onDragLeave={() => setDragActive(false)}
            onDrop={onDrop}
          >
            <label className="cursor-pointer text-sm font-medium text-move-best">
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
            <p className="mt-2 text-sm text-muted" data-testid="upload-filename">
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
          {uploadError && <p role="alert" className="text-sm text-error" data-testid="upload-error">{uploadError}</p>}
          {uploadedGame && (
            <p className="text-sm text-success" data-testid="upload-success">
              Uploaded. <Link className="underline" href={`/games/${uploadedGame.id}`}>Open replay</Link>
            </p>
          )}
          <button
            className="justify-self-start rounded bg-accent px-5 py-3 font-semibold text-accent-text disabled:opacity-60"
            type="submit"
            disabled={uploading}
            data-testid="upload-submit"
          >
            {uploading ? "Uploading…" : "Upload"}
          </button>
        </form>
      {uploading && <ChessLoader label="Uploading game…"/>}
      </section>

      <section aria-labelledby="recent-heading" className="rounded-card border border-line bg-card p-7">
        <h2 id="recent-heading" className="text-2xl font-semibold"><History aria-hidden />Recent games</h2>
        {listError && <p role="alert" className="mt-3 text-sm text-error">{listError}</p>}
        <ul className="game-list mt-4 max-h-80 overflow-y-auto" data-testid="recent-games">
          {games?.map((game) => (
            <li key={game.id} className="rounded-card border border-line bg-card p-5">
              <Link className="font-semibold text-move-best hover:underline" href={`/games/${game.id}`}>
                {gameTitle(game.players)}
              </Link>
              <p className="text-sm text-muted">{game.event ?? "Upload"} · {game.result ?? "—"} · {game.moveCount} {game.moveCount === 1 ? "move" : "moves"}</p>
            </li>
          ))}
          {!listError && !games && <li><ChessLoader label="Loading games…"/></li>}
          {!listError && games?.length === 0 && <li className="text-muted">No games yet.</li>}
        </ul>
        <Link href="/games" className="inline-flex items-center gap-1 mt-4 text-sm text-move-best">View all games <ArrowUpRight size={16} /></Link>
      </section>
      </div>

      <section aria-labelledby="historical-heading" className="mt-10 rounded-card border border-line bg-card p-7">
        <h2 id="historical-heading" className="text-xl font-semibold">Historical search</h2>
        <p className="mt-2 text-sm text-muted">Find famous games by player names with optional filters.</p>

        {sourceUnavailable && (
          <div className="mt-4 p-4 rounded-control bg-warning/10 border border-warning/40" role="alert" data-testid="source-unavailable">
            <p className="text-warning font-medium">Historical source unavailable</p>
            <p className="mt-1 text-sm text-warning">The historical game database is currently unavailable. Please <Link className="underline" href="#upload-heading">upload a PGN</Link> instead.</p>
          </div>
        )}

        <form className="mt-4 grid gap-4" onSubmit={onHistoricalSearch} data-testid="historical-search-form">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium">
              White player <span className="text-error">*</span>
              <input
                className="rounded border border-line p-3"
                type="text"
                placeholder="e.g. Priya Shah"
                value={searchWhite}
                onChange={(e) => setSearchWhite(e.target.value)}
                required
                data-testid="search-white"
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Black player <span className="text-error">*</span>
              <input
                className="rounded border border-line p-3"
                type="text"
                placeholder="e.g. Tomas Berg"
                value={searchBlack}
                onChange={(e) => setSearchBlack(e.target.value)}
                required
                data-testid="search-black"
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Event
              <input
                className="rounded border border-line p-3"
                type="text"
                placeholder="e.g. Harbor Cup"
                value={searchEvent}
                onChange={(e) => setSearchEvent(e.target.value)}
                data-testid="search-event"
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Year
              <input
                className="rounded border border-line p-3"
                type="number"
                placeholder="e.g. 2026"
                value={searchYear}
                onChange={(e) => setSearchYear(e.target.value)}
                min={1900}
                max={2030}
                data-testid="search-year"
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Round
              <input
                className="rounded border border-line p-3"
                type="text"
                placeholder="e.g. 3"
                value={searchRound}
                onChange={(e) => setSearchRound(e.target.value)}
                data-testid="search-round"
              />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Result
              <select
                className="rounded border border-line p-3"
                value={searchResult}
                onChange={(e) => setSearchResult(e.target.value)}
                data-testid="search-result"
              >
                <option value="">Any</option>
                <option value="1-0">1-0 (White wins)</option>
                <option value="0-1">0-1 (Black wins)</option>
                <option value="1/2-1/2">1/2-1/2 (Draw)</option>
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium">
              Colour
              <select
                className="rounded border border-line p-3"
                value={searchColor}
                onChange={(e) => setSearchColor(e.target.value as "white" | "black" | "")}
                data-testid="search-color"
              >
                <option value="">Any</option>
                <option value="white">White</option>
                <option value="black">Black</option>
              </select>
            </label>
          </div>
          {searchError && <p role="alert" className="text-sm text-error" data-testid="search-error">{searchError}</p>}
          <button
            className="justify-self-start rounded bg-accent px-5 py-3 font-semibold text-accent-text disabled:opacity-60"
            type="submit"
            disabled={searching}
            data-testid="search-submit"
          >
            {searching ? "Searching…" : "Search"}
          </button>
        </form>
        {searching && <ChessLoader label="Searching games…"/>}
        {candidates.length > 0 && (
          <div className="mt-6" data-testid="candidates-list">
            <h3 className="text-lg font-medium">{candidates.length === 1 ? "Unique match found" : "Multiple matches — choose one"}</h3>
            <ul className="mt-3 grid gap-3">
              {candidates.map((candidate) => (
                <li
                  key={candidate.id}
                  className={`rounded-card border bg-card p-4 ${selectedCandidate?.id === candidate.id ? "border-move-best/40 ring-2 ring-blue-200" : "border-line"}`}
                  data-testid={`candidate-${candidate.id}`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="font-semibold text-move-best">{candidate.white} vs {candidate.black}</p>
                      <p className="text-sm text-muted">
                        {candidate.event} · {candidate.played_at} · Round {candidate.round ?? "?"} · {candidate.result ?? "—"}
                      </p>
                      <p className="mt-1 text-xs text-muted">Source: {candidate.source_name}</p>
                    </div>
                    <button
                      className="flex-shrink-0 rounded bg-accent px-4 py-2 text-sm font-semibold text-accent-text hover:bg-accent-hover disabled:opacity-60"
                      onClick={() => setSelectedCandidate(candidate)}
                      disabled={selectedCandidate?.id === candidate.id || importing}
                      data-testid={`select-${candidate.id}`}
                    >
                      {selectedCandidate?.id === candidate.id ? "Selected" : "Select"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            {selectedCandidate && !importing && !importedGame && (
              <div className="mt-4 p-4 rounded-control bg-accent/10 border border-move-best/40" data-testid="import-section">
                <p className="text-sm text-move-best">Ready to import <strong>{selectedCandidate.white} vs {selectedCandidate.black}</strong> from {selectedCandidate.event} ({selectedCandidate.played_at}).</p>
                <button
                  className="mt-3 rounded bg-accent px-5 py-2 font-semibold text-accent-text hover:bg-accent-hover"
                  onClick={() => onImport(selectedCandidate)}
                  data-testid="import-button"
                >
                  Import game
                </button>
              </div>
            )}
            {importedGame && (
              <p className="mt-3 text-sm text-success" data-testid="import-success">
                Imported. <Link className="underline" href={`/games/${importedGame.id}`}>Open replay</Link>
              </p>
            )}
            {importing && <div className="mt-3 text-sm text-move-best" data-testid="importing"><ChessLoader label="Importing…"/></div>}
            {importError && <p role="alert" className="mt-3 text-sm text-error" data-testid="import-error">{importError}</p>}
          </div>
        )}
      </section>

      <section className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map(([title, href, description]) => (
          <Link className="rounded-card border border-line bg-card p-7 shadow-none hover:border-move-best/40" key={href} href={href}>
            <h2 className="text-xl font-semibold">{title}</h2>
            <p className="mt-3 text-muted">{description}</p>
          </Link>
        ))}
      </section>
    </>
  );
}