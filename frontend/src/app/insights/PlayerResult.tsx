import { ArrowUpRight } from "lucide-react";
import { platforms } from "./data";
import type { PublicPlayer } from "./search";

function gameCount(count: number, puzzle = false) {
  return count.toLocaleString() + (puzzle ? " puzzle" : " game") + (count === 1 ? "" : "s");
}

export function PlayerResult({ player }: { player: PublicPlayer }) {
  const site = platforms[player.platform];
  const url = (player.platform === "lichess" ? "https://lichess.org/@/" : "https://www.chess.com/member/") +
    encodeURIComponent(player.username);
  const facts = [
    player.country,
    player.joined && "Joined " + player.joined,
    player.lastSeen && "Last active " + player.lastSeen,
    player.total !== undefined && gameCount(player.total),
  ].filter(Boolean);
  return <section className="pi-live" aria-label="Live player profile">
    <div className="pi-row">
      <div>
        <em className="pi-cap">{site} · Public profile</em>
        <h2>{player.title && player.title + " "}{player.username}</h2>
        <p>{facts.join(" · ")}</p>
      </div>
      <a className="pi-link" href={url} target="_blank" rel="noopener noreferrer">
        Open on {site} <ArrowUpRight size={16}/>
      </a>
    </div>
    {player.partial ? <p role="status">The profile loaded, but ratings are temporarily unavailable. Retry shortly.</p>
      : !player.ratings.length ? <p>No public ratings recorded for the supported formats.</p>
      : <div className="pi-stats">
        {player.ratings.map(row => <section key={row.format}>
          <div className="pi-row">{row.format}</div>
          <strong>{row.rating}{row.provisional && "?"}</strong>
          {row.games !== undefined && <small>{gameCount(row.games, row.format === "Puzzle")}</small>}
          {row.best !== undefined && <small>Peak {row.best}</small>}
          {row.record && <small>{row.record.win} W · {row.record.draw} D · {row.record.loss} L</small>}
          {row.provisional && <small>Provisional rating</small>}
        </section>)}
      </div>}
    <small>Checked {new Date(player.checked).toLocaleTimeString()} · Public data from {site}. No games imported.</small>
    <small>ChessMind is independent and is not affiliated with Chess.com or Lichess.</small>
  </section>;
}
