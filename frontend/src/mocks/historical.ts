import type { components } from "../api/schema";
import { validateMockPgn, extractMoves } from "./pgn-rules";

export type HistoricalCandidate = components["schemas"]["Candidate"];
export type Game = components["schemas"]["Game"];

// Five synthetic games with fictional players
// Two games between the same pair (Priya Shah vs Tomas Berg) at different events for ambiguity testing
const SYNTHETIC_GAMES: Array<{
  id: string;
  source_name: string;
  source_ref: string;
  white: string;
  black: string;
  event: string;
  played_at: string;
  round: string;
  result: string;
  pgn_text: string;
}> = [
  {
    id: "a1111111-1111-4111-8111-111111111111",
    source_name: "Harbor Cup 2026 Archive",
    source_ref: "mock:harbor-cup-2026",
    white: "Priya Shah",
    black: "Tomas Berg",
    event: "Harbor Cup",
    played_at: "2026-06-12",
    round: "3",
    result: "1-0",
    pgn_text: `[Event "Harbor Cup"]
[Site "MOCK"]
[Date "2026.06.12"]
[Round "3"]
[White "Priya Shah"]
[Black "Tomas Berg"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 O-O 8. c3 d5 9. exd5 Nxd5 10. Nxd5 exd5 11. Rxe5 c6 12. Re3 Qd6 13. Qf3 Bf6 14. Bxd5 Qxd5 15. Rxe7 Rxe7 16. Qxd5 Re8 17. Qd3 Re6 18. Nd2 Qxd3 19. cxd3 Rd8 20. Nf3 g6 21. b4 a5 22. a3 axb4 23. axb4 Ra8 24. Ra1 Ra2 25. Rxa2 Rxa2 26. Nxd4 cxd4 27. Bxd4 Ra1+ 28. Kh2 Ra3 29. Bc3 Ra2 30. b5 cxb5 31. Bxb5 Rb2 32. Bc6 Rb1 33. d4 Rb2 34. Be4 Ra2 35. Bf5 Ra1 36. d5 Rb1 37. Bc7 Rb2 38. Bd6 Rb1 39. Be5 Rb2 40. Bf6 1-0`
  },
  {
    id: "b2222222-2222-4222-8222-222222222222",
    source_name: "Seaside Open 2025 Archive",
    source_ref: "mock:seaside-open-2025",
    white: "Priya Shah",
    black: "Tomas Berg",
    event: "Seaside Open",
    played_at: "2025-08-22",
    round: "4",
    result: "1/2-1/2",
    pgn_text: `[Event "Seaside Open"]
[Site "MOCK"]
[Date "2025.08.22"]
[Round "4"]
[White "Priya Shah"]
[Black "Tomas Berg"]
[Result "1/2-1/2"]

1. d4 Nf6 2. c4 e6 3. Nc3 Bb4 4. Qc2 O-O 5. a3 Bxc3+ 6. Qxc3 b6 7. Nf3 Bb7 8. e3 Ne4 9. Bd3 Nxc3 10. bxc3 d5 11. O-O c5 12. cxd5 exd5 13. Bc2 c4 14. Bb1 Nc6 15. Rac1 Qe7 16. Qe2 Rfe8 17. Rfd1 Rad8 18. h3 h6 19. Kh1 Bf8 20. Bg5 Bg7 21. Bxf6 Bxf6 22. Rc2 Qd6 23. Rdc1 Qd7 24. a4 a5 25. Qf3 Qd6 26. Qe2 Qd7 1/2-1/2`
  },
  {
    id: "c3333333-3333-4333-8333-333333333333",
    source_name: "Metropolitan Championship 2024",
    source_ref: "mock:metro-champ-2024",
    white: "Elena Rodriguez",
    black: "Marcus Chen",
    event: "Metropolitan Championship",
    played_at: "2024-11-03",
    round: "7",
    result: "0-1",
    pgn_text: `[Event "Metropolitan Championship"]
[Site "MOCK"]
[Date "2024.11.03"]
[Round "7"]
[White "Elena Rodriguez"]
[Black "Marcus Chen"]
[Result "0-1"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be7 8. f3 Be6 9. Qd2 O-O 10. O-O-O Nbd7 11. g4 b5 12. g5 b4 13. Ne2 Nb6 14. f4 exf4 15. Bxf4 Nc4 16. Bxc4 bxc3 17. bxc3 Bxc4 18. Nxc4 Qa5+ 19. Kb1 Rfc8 20. Qd3 Rxc4 21. Qxc4 Qxc4 22. Bxc4 Nxd4 23. Bxd4 Rxc4 24. Rxd4 Rxc4 25. Rhd1 Rxd4 26. Rxd4 Rc8 27. Rd7 Rc1+ 28. Ka2 Rc2+ 29. Ka3 Ra2# 0-1`
  },
  {
    id: "d4444444-4444-4444-8444-444444444444",
    source_name: "Riverside Rapid 2026",
    source_ref: "mock:riverside-rapid-2026",
    white: "Kenji Tanaka",
    black: "Sofia Andersson",
    event: "Riverside Rapid",
    played_at: "2026-02-14",
    round: "5",
    result: "1-0",
    pgn_text: `[Event "Riverside Rapid"]
[Site "MOCK"]
[Date "2026.02.14"]
[Round "5"]
[White "Kenji Tanaka"]
[Black "Sofia Andersson"]
[Result "1-0"]

1. c4 e5 2. Nc3 Nf6 3. Nf3 Nc6 4. g3 Bb4 5. Bg2 O-O 6. O-O Re8 7. d3 Bxc3 8. bxc3 d6 9. a3 a5 10. Nd2 Be6 11. e4 Nxd4 12. cxd4 exd4 13. Nb3 Qd7 14. Qc2 Rad8 15. Ba3 Bc4 16. Bxc4 Qxc4 17. Rfe1 Rxe1+ 18. Rxe1 Qd3 19. Qxd3 Rxd3 20. Rxd3 Bxb3 21. Rxb3 Nxb3 22. a4 Nc5 23. Kg2 Kf8 24. h3 Ke7 25. f3 Nd7 26. f4 Nc5 27. e5 dxe5 28. fxe5 Nxe4 29. Kf3 Nc5 30. Ke4 1-0`
  },
  {
    id: "e5555555-5555-4555-8555-555555555555",
    source_name: "Highland Tournament 2025",
    source_ref: "mock:highland-2025",
    white: "Amara Okonkwo",
    black: "Lars Nielsen",
    event: "Highland Tournament",
    played_at: "2025-07-19",
    round: "2",
    result: "1/2-1/2",
    pgn_text: `[Event "Highland Tournament"]
[Site "MOCK"]
[Date "2025.07.19"]
[Round "2"]
[White "Amara Okonkwo"]
[Black "Lars Nielsen"]
[Result "1/2-1/2"]

1. Nf3 Nf6 2. g3 g6 3. Bg2 Bg7 4. O-O O-O 5. d3 d6 6. Nbd2 e5 7. e4 c6 8. c3 Qc7 9. Re1 Rd8 10. Nf1 Nbd7 11. Ng3 Nh5 12. h3 f5 13. f4 Nf6 14. Qe2 fxe4 15. dxe4 Ng4 16. Bxg4 Bxg4 17. Nf5 Bxf5 18. exf5 Qxf4 19. Qxf4 exf4 20. Rxe8+ Rxe8 21. Re1 Rxe1+ 22. Kg2 Re4 23. a3 Kf7 24. b4 Ke6 25. b5 cxb5 26. axb4 Kd5 27. bxc6 bxc6 28. c4+ Kc5 29. Rd1+ Kb5 30. Rd2 a5 31. Kf3 a4 32. Ke4 b5 33. cxb5+ Kxb5 34. Kd3 Ka5 35. Kc3 Ka4 36. Kb2 Ka3 37. Kxa2 1/2-1/2`
  }
];

// In-memory store for candidates (simulates source adapter)
const candidates = new Map<string, HistoricalCandidate>();

function initCandidates() {
  for (const g of SYNTHETIC_GAMES) {
    candidates.set(g.id, {
      id: g.id,
      source_name: g.source_name,
      source_ref: g.source_ref,
      white: g.white,
      black: g.black,
      event: g.event,
      played_at: g.played_at,
      round: g.round,
      result: g.result,
      pgn_ref: g.source_ref,
    });
  }
}

initCandidates();

export function searchHistoricalGames(
  white: string,
  black: string,
  filters?: {
    event?: string;
    year?: number;
    played_at?: string;
    round?: string;
    result?: string;
    color?: "white" | "black";
  }
): HistoricalCandidate[] {
  const results = Array.from(candidates.values()).filter((c) => {
    const whiteMatch = c.white.toLowerCase().includes(white.toLowerCase());
    const blackMatch = c.black.toLowerCase().includes(black.toLowerCase());
    if (!whiteMatch || !blackMatch) return false;

    if (filters?.event && c.event?.toLowerCase() !== filters.event.toLowerCase()) return false;
    if (filters?.year && c.played_at && !c.played_at.startsWith(filters.year.toString())) return false;
    if (filters?.played_at && c.played_at !== filters.played_at) return false;
    if (filters?.round && c.round !== filters.round) return false;
    if (filters?.result && c.result !== filters.result) return false;
    if (filters?.color === "white" && c.white.toLowerCase() !== white.toLowerCase()) return false;
    if (filters?.color === "black" && c.black.toLowerCase() !== black.toLowerCase()) return false;

    return true;
  });

  return results;
}

export function getCandidateById(candidateId: string): HistoricalCandidate | null {
  return candidates.get(candidateId) ?? null;
}

export function importHistoricalGame(candidateId: string, userId: string): Game {
  const candidate = candidates.get(candidateId);
  if (!candidate) {
    throw new Error("Candidate not found");
  }

  const synthetic = SYNTHETIC_GAMES.find((g) => g.id === candidateId);
  let pgnText: string;
  let moves: ReturnType<typeof extractMoves>;

  if (synthetic) {
    // Use the full synthetic game PGN
    validateMockPgn(synthetic.pgn_text);
    pgnText = synthetic.pgn_text;
    moves = extractMoves(synthetic.pgn_text);
  } else {
    // Fallback: create a minimal PGN from candidate metadata
    const dateStr = candidate.played_at ? candidate.played_at.replace(/-/g, ".") : "2026.01.01";
    pgnText = `[Event "${candidate.event ?? "Historical Game"}"]
[Site "MOCK"]
[Date "${dateStr}"]
[Round "${candidate.round ?? "1"}"]
[White "${candidate.white}"]
[Black "${candidate.black}"]
[Result "${candidate.result ?? "*"}"]

1. e4 e5 *`;
    try {
      validateMockPgn(pgnText);
      moves = extractMoves(pgnText);
    } catch {
      // If even minimal PGN fails, use empty moves
      moves = [];
    }
  }

  const game: Game = {
    id: crypto.randomUUID(),
    user_id: userId,
    source_type: "historical",
    source_name: candidate.source_name,
    source_url: null,
    players: { white: candidate.white, black: candidate.black },
    event: candidate.event,
    played_at: candidate.played_at,
    round: candidate.round,
    result: candidate.result,
    user_color: "unknown", // historical games don't have user_color
    pgn_text: pgnText,
    moves,
    created_at: new Date().toISOString(),
  };

  return game;
}

// Simulate SOURCE_UNAVAILABLE error for testing
export function setSourceUnavailable(unavailable: boolean) {
  // In a real implementation, this would control the adapter
  // For mock, we'll use a simple flag
  (globalThis as { __MOCK_SOURCE_UNAVAILABLE?: boolean }).__MOCK_SOURCE_UNAVAILABLE = unavailable;
}

export function isSourceUnavailable(): boolean {
  return (globalThis as { __MOCK_SOURCE_UNAVAILABLE?: boolean }).__MOCK_SOURCE_UNAVAILABLE === true;
}