import type { components } from "../api/schema";
import { Chess } from "chess.js";

export type Puzzle = components["schemas"]["Puzzle"];
export type Attempt = components["schemas"]["Attempt"];
type PuzzleGeneration = components["schemas"]["PuzzleGeneration"];
type Job = components["schemas"]["Job"];

export type PuzzleSolution = {
  solver_moves: string[];
  engine_replies: Record<string, string>;
};

type CatalogEntry = {
  puzzle: Puzzle;
  solution: PuzzleSolution;
  expectedOutcome?:
    | { kind: "mate" }
    | { kind: "material"; winner: "white" | "black"; minimumGain: number };
};

type CatalogEntryOptions = {
  verification_status?: string;
  expectedOutcome?: CatalogEntry["expectedOutcome"];
};

function entry(
  id: string,
  fen: string,
  side_to_move: "white" | "black",
  theme: string,
  difficulty: "easy" | "medium" | "hard",
  solution: PuzzleSolution,
  options: CatalogEntryOptions = {},
): CatalogEntry {
  return {
    puzzle: {
      id,
      source_game_id: null,
      source_position_id: null,
      owner_user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      fen,
      side_to_move,
      theme,
      difficulty,
      verification_status: (options.verification_status ?? "verified") as Puzzle["verification_status"],
      mock: true,
    },
    solution,
    expectedOutcome: options.expectedOutcome,
  };
}

const catalog: CatalogEntry[] = [
  entry(
    "55555555-5555-4555-8555-000000000001",
    "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
    "white",
    "back_rank_mate",
    "easy",
    { solver_moves: ["a1a8"], engine_replies: {} },
    { expectedOutcome: { kind: "mate" } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000004",
    "r1b1rqk1/pp3p1p/2n1p1pQ/3p3N/3P4/2PB4/P4PPP/R4RK1 w - - 3 18",
    "white",
    "mate_in_n",
    "medium",
    {
      solver_moves: ["h5f6", "h6h7"],
      engine_replies: { h5f6: "g8h8" },
    },
    { expectedOutcome: { kind: "mate" } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000002",
    "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
    "white",
    "pin",
    "medium",
    {
      solver_moves: ["g1f3", "f1b5"],
      engine_replies: { g1f3: "b8c6" },
    },
    { verification_status: "rejected_ambiguous" },
  ),
  entry(
    "55555555-5555-4555-8555-000000000003",
    "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
    "white",
    "ambiguous_candidate",
    "easy",
    { solver_moves: ["a1a8", "a1a7"], engine_replies: {} },
    { verification_status: "rejected_ambiguous" },
  ),
  entry(
    "55555555-5555-4555-8555-000000000005",
    "1kbr3r/ppp1n3/5q1b/4Bp1p/2BP3N/1QP2R1P/PP3KP1/7R b - - 5 23",
    "black",
    "hanging_piece",
    "medium",
    {
      solver_moves: ["f6h4", "h4g5"],
      engine_replies: { f6h4: "g2g3" },
    },
    { expectedOutcome: { kind: "material", winner: "black", minimumGain: 3 } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000006",
    "r1b3rk/2q2p2/1n2p2n/p2pP1NP/P1pP1QP1/1pP5/1P3PB1/R3R1K1 w - - 5 27",
    "white",
    "fork",
    "hard",
    {
      solver_moves: ["f4f6", "f6h6"],
      engine_replies: { f4f6: "g8g7" },
    },
    { expectedOutcome: { kind: "material", winner: "white", minimumGain: 3 } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000007",
    "5r1k/7p/2p1PqpP/p4p2/5P2/1P2P3/1Q4PK/8 w - - 1 38",
    "white",
    "pin",
    "hard",
    {
      solver_moves: ["e6e7", "b2f6", "e7e8q"],
      engine_replies: { e6e7: "h8g8", b2f6: "f8f6" },
    },
    { expectedOutcome: { kind: "material", winner: "white", minimumGain: 8 } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000008",
    "7k/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1",
    "white",
    "back_rank_mate",
    "easy",
    {
      solver_moves: ["a1a8"],
      engine_replies: {},
    },
    { expectedOutcome: { kind: "mate" } },
  ),
  entry(
    "55555555-5555-4555-8555-000000000009",
    "7k/5ppp/5KQ1/8/8/8/8/8 w - - 0 1",
    "white",
    "mate_in_n",
    "easy",
    {
      solver_moves: ["g6g7"],
      engine_replies: {},
    },
    { expectedOutcome: { kind: "mate" } },
  ),
  entry(
    "05zkW",
    "r1b2rk1/pp4pp/1q2pb2/1P1p4/3P4/P2B1N2/6PP/RN1Q1RK1 b - - 0 15",
    "black",
    "fork",
    "easy",
    { solver_moves: ["f6d4", "d4a1"], engine_replies: {"f6d4": "g1h1"} }
    
  ),
  entry(
    "01J3q",
    "r3r1k1/ppq1pp2/2p3nb/2Pp3p/3Pn2N/1P2P2P/PB3QP1/R4RK1 w - - 0 24",
    "white",
    "fork",
    "easy",
    { solver_moves: ["f2f7", "h4g6"], engine_replies: {"f2f7": "g8h8"} }
    
  ),
  entry(
    "08UyM",
    "r4b2/p1kp4/b1p1p3/6QP/8/2P1R3/P1P2P1q/3RK3 w - - 4 28",
    "white",
    "fork",
    "medium",
    { solver_moves: ["g5a5", "a5a6"], engine_replies: {"g5a5": "c7c8"} }
    
  ),
  entry(
    "02T47",
    "r3k2r/pp1qppbp/2p2np1/4B3/3P4/2N2Q2/PPP3PP/R3R1K1 w kq - 5 15",
    "white",
    "pin",
    "easy",
    { solver_moves: ["e5f6", "f3f6"], engine_replies: {"e5f6": "g7f6"} }
    
  ),
  entry(
    "07CoK",
    "5k1r/1p1n1pp1/p2q1n1p/3p4/P1pP4/5N2/1PPB1PPP/R3Q1K1 w - - 0 19",
    "white",
    "pin",
    "easy",
    { solver_moves: ["d2b4", "e1b4"], engine_replies: {"d2b4": "d6b4"} }
    
  ),
  entry(
    "0Aceb",
    "8/2p2Qbk/pp2P3/5p2/P5b1/7q/5R2/6K1 w - - 3 39",
    "white",
    "pin",
    "medium",
    { solver_moves: ["f2h2", "g1h2"], engine_replies: {"f2h2": "h3h2"} }
    
  ),
  entry(
    "0RKoh",
    "1q2r2k/p5p1/1p1R3p/2p5/P1P5/2PQ1P1P/6P1/7K b - - 3 34",
    "black",
    "pin",
    "hard",
    { solver_moves: ["e8e1", "e1e6"], engine_replies: {"e8e1": "h1h2"} }
    
  ),
  entry(
    "01BG7",
    "r4nk1/2q2p1p/6p1/1p4Q1/2pPp1N1/p1P3R1/6PP/6K1 w - - 0 26",
    "white",
    "pin",
    "hard",
    { solver_moves: ["g4h6", "h6f5"], engine_replies: {"g4h6": "g8g7"} }
    
  ),
  entry(
    "0PmYJ",
    "r1bq1rk1/ppp2pp1/3b2Q1/4p1p1/2BnP3/3P2N1/PP3PPP/R1B1K2R w KQ - 0 14",
    "white",
    "pin",
    "hard",
    { solver_moves: ["g3h5", "c1d2"], engine_replies: {"g3h5": "d6b4"} }
    
  ),
  entry(
    "087y8",
    "8/2R1P3/8/6p1/2KR3P/kP2r3/6r1/8 b - - 1 47",
    "black",
    "skewer",
    "easy",
    { solver_moves: ["g2c2", "c2c7"], engine_replies: {"g2c2": "c4d5"} }
    
  ),
  entry(
    "0Tn4d",
    "7R/8/8/8/4p3/6K1/r3k3/8 w - - 2 66",
    "white",
    "skewer",
    "easy",
    { solver_moves: ["h8h2", "h2a2"], engine_replies: {"h8h2": "e2d3"} }
    
  ),
  entry(
    "0RcKJ",
    "8/8/p2r2p1/1p6/1P3pK1/1P1k4/7P/4R3 w - - 6 47",
    "white",
    "skewer",
    "easy",
    { solver_moves: ["e1d1", "d1d6"], engine_replies: {"e1d1": "d3c3"} }
    
  ),
  entry(
    "0Bzyu",
    "6k1/r1q5/5R2/1p6/1K5Q/P1PB4/1P6/6r1 b - - 6 44",
    "black",
    "skewer",
    "medium",
    { solver_moves: ["a7a4", "a4h4"], engine_replies: {"a7a4": "b4b3"} }
    
  ),
  entry(
    "0P2Lm",
    "2kr2r1/5p2/p2pp3/1p2n1q1/4Q3/1B2RP2/PPP2P1P/R4K2 b - - 4 20",
    "black",
    "skewer",
    "medium",
    { solver_moves: ["g5g1", "g1a1"], engine_replies: {"g5g1": "f1e2"} }
    
  ),
  entry(
    "0ATT4",
    "5r1k/1pQqbpp1/1n2p3/pP1pP3/P2P4/3BPN2/6PP/2R3K1 b - - 4 28",
    "black",
    "skewer",
    "hard",
    { solver_moves: ["f8c8", "c8c1"], engine_replies: {"f8c8": "c7b6"} }
    
  ),
  entry(
    "0MP1P",
    "1rb2k1r/ppN1ppbp/6p1/4n3/7P/5N2/PPP3P1/2KR1B1R w - - 6 16",
    "white",
    "back_rank_mate",
    "easy",
    { solver_moves: ["d1d8"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0HUkq",
    "r1b2rk1/pp4pp/1q6/4R1Q1/8/1NP5/P1P2PPP/R5K1 b - - 0 18",
    "black",
    "back_rank_mate",
    "easy",
    { solver_moves: ["b6f2", "f2f1", "f8f1"], engine_replies: {"b6f2": "g1h1", "f2f1": "a1f1"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0E71c",
    "2r3k1/pp4pp/4p3/3pP3/2q3rP/2PR4/2PK1Q2/5R2 w - - 2 25",
    "white",
    "back_rank_mate",
    "easy",
    { solver_moves: ["f2f7", "f7f8", "f1f8"], engine_replies: {"f2f7": "g8h8", "f7f8": "c8f8"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "07Av5",
    "2q1rk2/1Q2Rp2/4p1p1/1P2P2p/3p4/P2PP3/5PPP/6K1 b - - 0 29",
    "black",
    "back_rank_mate",
    "medium",
    { solver_moves: ["c8c1"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0Akde",
    "r1r3k1/4Q1p1/p3N1p1/8/1p3N2/5n2/PP5R/K1Bb4 b - - 0 29",
    "black",
    "back_rank_mate",
    "medium",
    { solver_moves: ["c8c1"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0HAOv",
    "r1b1r1k1/ppp2ppp/8/3p4/2qn4/P1P2P2/1BPQ2PP/2KRR3 w - - 0 17",
    "white",
    "back_rank_mate",
    "medium",
    { solver_moves: ["e1e8"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0QCkM",
    "1R6/4kp1p/4p1p1/3B4/P7/1Pn2N2/1r3PPP/6K1 b - - 0 34",
    "black",
    "back_rank_mate",
    "hard",
    { solver_moves: ["b2b1", "b1e1"], engine_replies: {"b2b1": "f3e1"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0Mvwc",
    "rn2Qbk1/ppp2ppp/8/8/2P3b1/3P1qP1/P2B1P1P/R3R1K1 w - - 2 19",
    "white",
    "back_rank_mate",
    "hard",
    { solver_moves: ["e8f8", "d2b4", "b4c5", "e1e8"], engine_replies: {"e8f8": "g8f8", "d2b4": "c7c5", "b4c5": "f8g8"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "04NG5",
    "2r3k1/pp3pbp/4p1pB/8/1P6/q6P/5PP1/2R3K1 w - - 0 26",
    "white",
    "hanging_piece",
    "easy",
    { solver_moves: ["c1c8", "c8f8"], engine_replies: {"c1c8": "g7f8"} }
    
  ),
  entry(
    "0FMl9",
    "2r3k1/1Q3pp1/3p1q1p/p3n3/Pp2P3/1P4PP/5PB1/3r1RK1 w - - 0 29",
    "white",
    "hanging_piece",
    "easy",
    { solver_moves: ["b7c8", "f1d1"], engine_replies: {"b7c8": "g8h7"} }
    
  ),
  entry(
    "0ExW4",
    "1rb2rk1/p3ppb1/2pp2p1/6BP/4P2P/2PB1n2/PqQN4/1R2K2R w K - 0 17",
    "white",
    "hanging_piece",
    "easy",
    { solver_moves: ["d2f3", "c2b1", "d3b1"], engine_replies: {"d2f3": "b2b1", "c2b1": "b8b1"} }
    
  ),
  entry(
    "0JbPk",
    "6k1/p5pp/bp6/4Pr2/3P3b/2P4Q/PPK4P/1RB1q3 w - - 0 26",
    "white",
    "hanging_piece",
    "medium",
    { solver_moves: ["h3f5", "c1d2"], engine_replies: {"h3f5": "e1e2"} }
    
  ),
  entry(
    "08s6l",
    "r3k2r/ppp1bppp/8/3PQ3/1q6/P3B3/1P4PP/RN2R1K1 b kq - 0 15",
    "black",
    "hanging_piece",
    "medium",
    { solver_moves: ["b4e1"], engine_replies: {} }
    
  ),
  entry(
    "0PX4C",
    "3k4/R7/p1r5/4p3/4P3/P2Kb3/1P6/7R b - - 6 45",
    "black",
    "hanging_piece",
    "medium",
    { solver_moves: ["e3a7", "d8c7"], engine_replies: {"e3a7": "h1h8"} }
    
  ),
  entry(
    "0NeO2",
    "5rk1/1b3ppp/pq2pn2/1pr5/N3P3/P4Q1P/BP3PP1/2RR2K1 b - - 1 22",
    "black",
    "hanging_piece",
    "hard",
    { solver_moves: ["b5a4", "b6c5"], engine_replies: {"b5a4": "c1c5"} }
    
  ),
  entry(
    "05W1D",
    "1r4rk/6pp/7N/q4p2/6bb/P2PP1P1/5P1P/2B2KR1 w - - 0 29",
    "white",
    "mate_in_n",
    "easy",
    { solver_moves: ["h6f7"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0GIAd",
    "1r6/2Q4p/kp6/1p2K3/3Pp3/1R2P2P/6q1/7r w - - 2 51",
    "white",
    "mate_in_n",
    "easy",
    { solver_moves: ["b3a3"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "03WAB",
    "k2r1r2/3R1Qpp/p3p3/4q3/1p6/3P4/3K1P1P/6R1 w - - 1 30",
    "white",
    "mate_in_n",
    "easy",
    { solver_moves: ["d7a7", "f7b7"], engine_replies: {"d7a7": "a8b8"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0BFcC",
    "8/p3R3/8/2P5/8/3kp3/Pr6/4K3 b - - 0 43",
    "black",
    "mate_in_n",
    "medium",
    { solver_moves: ["b2b1"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0P5kz",
    "2r4k/p1q3rp/1p1pQBp1/nP1P1p2/5P2/P7/6PP/4R2K w - - 15 30",
    "white",
    "mate_in_n",
    "medium",
    { solver_moves: ["e6e8", "e1e8"], engine_replies: {"e6e8": "c8e8"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0N3vD",
    "N6k/pp6/3p1pP1/4p3/3n1r1b/3P3R/PPP3K1/7R b - - 2 32",
    "black",
    "mate_in_n",
    "hard",
    { solver_moves: ["f4f2", "d4e2"], engine_replies: {"f4f2": "g2g1"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0DYyu",
    "3kr3/pp4pp/2p1Qn2/5Bq1/8/2N2P1P/PP3P2/5K2 w - - 5 26",
    "white",
    "mate_in_n",
    "hard",
    { solver_moves: ["e6d6", "d6d7"], engine_replies: {"e6d6": "f6d7"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0LuAt",
    "r1b2rk1/1pQ2ppp/p7/4p3/P3Pn2/1B3P2/1qP3PP/3R1R1K w - - 6 19",
    "white",
    "mate_in_n",
    "hard",
    { solver_moves: ["c7f7", "d1d8"], engine_replies: {"c7f7": "f8f7"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "08GOE",
    "8/2R2pkp/1p4p1/3P4/2nP4/2P3P1/P6q/2KQ4 b - - 0 26",
    "black",
    "mate_in_n",
    "easy",
    { solver_moves: ["h2b2"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0342j",
    "r2qkb1r/1b1pnppp/p3p3/n3P3/2p1N3/5N2/PPPPQPPP/R1B2RK1 w kq - 3 11",
    "white",
    "mate_in_n",
    "easy",
    { solver_moves: ["e4d6"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "01zHy",
    "8/3r2p1/R7/3pkP1p/6P1/4K3/7P/8 w - - 0 43",
    "white",
    "mate_in_n",
    "easy",
    { solver_moves: ["a6e6"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0QSAi",
    "r5nr/p2nq2p/2ppk1p1/4p1p1/2N1P3/2P1P3/PP4PP/R2Q1RK1 w - - 0 16",
    "white",
    "mate_in_n",
    "medium",
    { solver_moves: ["d1g4"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "08hkJ",
    "8/pp3Q2/5p1k/3K4/P1P2qP1/1PP5/8/8 b - - 5 52",
    "black",
    "mate_in_n",
    "medium",
    { solver_moves: ["f4e5"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0B6bi",
    "3rk3/pQ2b3/8/6r1/8/3p2q1/PPP1R1P1/6K1 w - - 0 39",
    "white",
    "mate_in_n",
    "medium",
    { solver_moves: ["b7e7"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "02pAU",
    "2r3k1/1p3p1p/p4Bp1/3bPp2/1q1P3Q/6R1/Pr4PP/6RK w - - 4 28",
    "white",
    "mate_in_n",
    "hard",
    { solver_moves: ["h4h7", "g3h3", "h3h8"], engine_replies: {"h4h7": "g8h7", "g3h3": "h7g8"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "097SH",
    "8/8/R5pp/7k/7P/p5P1/r4PK1/8 w - - 0 43",
    "white",
    "mate_in_n",
    "hard",
    { solver_moves: ["g2h3", "g3g4"], engine_replies: {"g2h3": "g6g5"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "03lYP",
    "3r1k1r/pp1Q1ppp/2n3q1/1B6/8/8/PP3PPP/4R1K1 w - - 4 20",
    "white",
    "mate_in_n",
    "hard",
    { solver_moves: ["d7d8", "e1e8"], engine_replies: {"d7d8": "c6d8"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0GMH5",
    "r1bq1r2/p1p3k1/3p1pP1/4pP1Q/2pnP3/3P4/PPP3R1/RN3K2 w - - 0 19",
    "white",
    "mate_in_n",
    "easy",
    { solver_moves: ["h5h7"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0ByHj",
    "6Bk/ppp3pp/1q4nQ/8/1P6/P1B5/3P1b1P/5R1K b - - 0 26",
    "black",
    "mate_in_n",
    "easy",
    { solver_moves: ["b6c6", "c6d5"], engine_replies: {"b6c6": "g8d5"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0Jb70",
    "6k1/R5p1/2pr4/1p4N1/p5PP/P4P2/1P5r/2K5 w - - 1 35",
    "white",
    "mate_in_n",
    "easy",
    { solver_moves: ["a7a8", "a8d8"], engine_replies: {"a7a8": "d6d8"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0E8E3",
    "8/1p3p2/p3p1pk/P6p/3Q3P/2P2qP1/1P6/6K1 w - - 2 41",
    "white",
    "mate_in_n",
    "medium",
    { solver_moves: ["d4h8"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "06Ewf",
    "7Q/8/1pN3k1/p1b2pp1/2P5/PP6/3q1PK1/8 w - - 14 44",
    "white",
    "mate_in_n",
    "medium",
    { solver_moves: ["c6e5"], engine_replies: {} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0DEms",
    "6r1/pp3p1k/1n6/1B1PQpq1/8/7p/PR5p/5R1K b - - 4 33",
    "black",
    "mate_in_n",
    "hard",
    { solver_moves: ["g5g1", "h2g1q"], engine_replies: {"g5g1": "f1g1"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "08DYP",
    "2r2r2/p4kb1/2N3pp/1BN2n2/8/P7/1P4PP/4R1K1 w - - 3 30",
    "white",
    "mate_in_n",
    "hard",
    { solver_moves: ["b5c4", "c5e4"], engine_replies: {"b5c4": "f7f6"} }
    , { expectedOutcome: { kind: "mate" } }
  ),
  entry(
    "0CM0F",
    "r1bq1rk1/pp4bp/4pnp1/8/2PpNB2/3B3P/PP3PP1/R2Q1RK1 b - - 1 14",
    "black",
    "discovered_attack",
    "easy",
    { solver_moves: ["f6e4", "f8f4"], engine_replies: {"f6e4": "d3e4"} }
    
  ),
  entry(
    "0TCvv",
    "8/6bk/5p2/4p2p/2Pp2bP/3q1NQ1/4rBP1/5RK1 w - - 11 42",
    "white",
    "discovered_attack",
    "easy",
    { solver_moves: ["f3g5", "g3d3"], engine_replies: {"f3g5": "f6g5"} }
    
  ),
  entry(
    "03aHZ",
    "r2r2k1/1pq1ppbp/p4np1/8/2B1b3/1P2P3/PBQ1NPPP/2R2RK1 w - - 6 16",
    "white",
    "discovered_attack",
    "easy",
    { solver_moves: ["c4f7", "c2c7"], engine_replies: {"c4f7": "g8f7"} }
    
  ),
  entry(
    "0M0Y7",
    "r2r4/pbk3q1/1pp4p/4Qp2/8/1BN5/PPPB3P/R4R1K b - - 0 28",
    "black",
    "discovered_attack",
    "medium",
    { solver_moves: ["g7e5", "c6c5"], engine_replies: {"g7e5": "d2f4"} }
    
  ),
  entry(
    "0MtQV",
    "r6k/3R4/n4p2/pN3n1q/P2P1Nr1/4PQ1p/1P3P1P/5R1K b - - 1 30",
    "black",
    "discovered_attack",
    "medium",
    { solver_moves: ["g4g1", "h5f3"], engine_replies: {"g4g1": "h1g1"} }
    
  ),
  entry(
    "06cl2",
    "3rr1k1/ppp2ppp/8/7b/3q4/P2B1P2/2P3PP/R2QR2K w - - 2 18",
    "white",
    "discovered_attack",
    "medium",
    { solver_moves: ["e1e8", "d3h7", "d1d4"], engine_replies: {"e1e8": "d8e8", "d3h7": "g8h7"} }
    
  ),
  entry(
    "0DrGp",
    "rn6/1pp3pk/pb2Q2p/4P3/1P1rNq2/P4P2/4BP1P/3RK2R b K - 2 18",
    "black",
    "discovered_attack",
    "hard",
    { solver_moves: ["d4e4", "b6f2"], engine_replies: {"d4e4": "f3e4"} }
    
  ),
  entry(
    "08QJL",
    "1r3rk1/1p2pp1p/p1b2bp1/3Bn3/2P2P2/PPN3Pq/2Q1P2P/1RB2RK1 b - - 0 19",
    "black",
    "discovered_attack",
    "hard",
    { solver_moves: ["e5g4", "f6c3", "b7c6"], engine_replies: {"e5g4": "e2e3", "f6c3": "d5c6"} }
    
  ),
  entry(
    "0Qp3v",
    "3r1rk1/1p1q2pp/4p3/p1p1PbP1/2PnpPB1/PP2Q2P/1B1R2K1/5R2 b - - 6 25",
    "black",
    "discovered_attack",
    "hard",
    { solver_moves: ["f5g4", "d4f5", "d7d2"], engine_replies: {"f5g4": "h3g4", "d4f5": "g4f5"} }
    
  ),
  entry(
    "0FJ9d",
    "5rk1/2p3pp/p7/5P2/3P4/2P4P/PP3KQq/R1B5 b - - 4 27",
    "black",
    "deflection",
    "easy",
    { solver_moves: ["f8f5", "f5f4", "h2g2"], engine_replies: {"f8f5": "c1f4", "f5f4": "f2e3"} }
    
  ),
  entry(
    "09fzv",
    "5b1k/p1p4p/1p2B1p1/3P4/8/1P2q3/P1P2QPP/6K1 b - - 2 26",
    "black",
    "deflection",
    "easy",
    { solver_moves: ["e3c1", "f8c5", "c1f1"], engine_replies: {"e3c1": "f2f1", "f8c5": "g1h1"} }
    
  ),
  entry(
    "0OO8j",
    "5rk1/6p1/Kpp4p/1r3N2/6P1/P2P3P/8/5R2 w - - 2 45",
    "white",
    "deflection",
    "easy",
    { solver_moves: ["f5e7", "f1f8"], engine_replies: {"f5e7": "g8h7"} }
    
  ),
  entry(
    "0T0qx",
    "7k/ppp3b1/4Qrqp/6p1/PP2Rp2/2r2P1P/6PB/3R2K1 w - - 2 28",
    "white",
    "deflection",
    "medium",
    { solver_moves: ["d1d8", "d8f8", "e6g6"], engine_replies: {"d1d8": "g7f8", "d8f8": "f6f8"} }
    
  ),
  entry(
    "0Nt5D",
    "4r1k1/6p1/3pp1qp/1R2p3/3PP2b/PP4P1/NB3RK1/3Q4 b - - 0 25",
    "black",
    "deflection",
    "medium",
    { solver_moves: ["g6g3", "g3f2"], engine_replies: {"g6g3": "g2h1"} }
    
  ),
  entry(
    "09EXc",
    "3r2k1/4Qpp1/R6p/2p2B1n/2P2PK1/4PR1P/P5P1/3r3q b - - 6 30",
    "black",
    "deflection",
    "medium",
    { solver_moves: ["h1g2", "g2f3"], engine_replies: {"h1g2": "g4h4"} }
    
  ),
  entry(
    "0PghZ",
    "2b5/5p1k/p5p1/Pp3q2/1Pp1p2p/2P1P2P/3Q1PK1/3R1N2 b - - 0 36",
    "black",
    "deflection",
    "hard",
    { solver_moves: ["f5f3", "c8h3", "f3g2"], engine_replies: {"f5f3": "g2g1", "c8h3": "f1h2"} }
    
  ),
];

const published = catalog.filter((item) => item.puzzle.verification_status === "verified");

const hintCounts = new Map<string, number>();
const themeGiven = new Set<string>(); // puzzle IDs that have received theme hint
const moveHintLevels = new Map<string, number>(); // "puzzleId:moveIndex" -> level (0=none yet, 1=piece given, 2=square given, 3=done)

export function resetHintCounts(): void {
  hintCounts.clear();
  themeGiven.clear();
  moveHintLevels.clear();
}

export function stripSolution(puzzle: Puzzle & { solution_json?: unknown }): Puzzle {
  const rest = { ...puzzle };
  delete rest.solution_json;
  return rest;
}

export function nextPuzzle(offset = 0): Puzzle {
  const index = ((offset % published.length) + published.length) % published.length;
  const pick = published[index];
  hintCounts.set(pick.puzzle.id, 0);
  themeGiven.delete(pick.puzzle.id);
  for(const key of moveHintLevels.keys())if(key.startsWith(pick.puzzle.id+":"))moveHintLevels.delete(key);
  return stripSolution(pick.puzzle);
}

let puzzleCursor = 0;
let lastPuzzleId: string | null = null;

import {choosePuzzle} from "../lib/puzzle-order";
export function nextUnseen(seen:string[],theme:string|null){
  const eligible=published.filter(item=>!theme||item.puzzle.theme===theme);
  const id=choosePuzzle(eligible.map(item=>item.puzzle.id),seen);
  if(!id)return null;
  return nextPuzzle(published.findIndex(item=>item.puzzle.id===id));
}

export function nextPuzzleSequential(): Puzzle {
  if (published.length === 0) throw new Error("No verified mock puzzles are available");
  let index = puzzleCursor % published.length;
  if (published.length > 1 && published[index].puzzle.id === lastPuzzleId) {
    index = (index + 1) % published.length;
  }
  const puzzle = nextPuzzle(index);
  lastPuzzleId = puzzle.id;
  puzzleCursor = (index + 1) % published.length;
  return puzzle;
}

export function nextPuzzleForTheme(theme: string): Puzzle | null {
  const index = published.findIndex((item) => item.puzzle.theme === theme);
  if (index < 0) return null;
  const puzzle = nextPuzzle(index);
  lastPuzzleId = puzzle.id;
  puzzleCursor = (index + 1) % published.length;
  return puzzle;
}

export function findPuzzle(id: string): CatalogEntry | null {
  return catalog.find((item) => item.puzzle.id === id) ?? null;
}

export function puzzleHint(puzzleId: string, submittedMoves: string[] = []): { hint: string; hints_used: number; hint_level: "theme" | "from_square"; remaining_for_move: number } | null {
  const found = findPuzzle(puzzleId);
  if (!found || found.puzzle.verification_status !== "verified") return null;

  const solverMoves = found.solution.solver_moves;
  const engineReplies = found.solution.engine_replies;

  // Validate submittedMoves is a prefix of solverMoves
  const isPrefix = submittedMoves.length <= solverMoves.length &&
    submittedMoves.every((move, index) => move === solverMoves[index]);

  // If submittedMoves is not a valid prefix, treat as no moves submitted
  const validSubmittedMoves = isPrefix ? submittedMoves : [];

  const moveIndex = validSubmittedMoves.length;
  if (moveIndex >= solverMoves.length) {
    return null; // All moves already played
  }

  const nextMove = solverMoves[validSubmittedMoves.length];
  const fromSquare = nextMove.slice(0, 2);
  const toSquare = nextMove.slice(2, 4);

  // Build board by replaying submitted moves and engine replies
  const chess = new Chess(found.puzzle.fen);
  for (let i = 0; i < validSubmittedMoves.length; i++) {
    const move = validSubmittedMoves[i];
    chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move.slice(4) || undefined });
    // Apply engine reply if exists and there are more solver moves
    if (i < solverMoves.length - 1) {
      const reply = engineReplies[validSubmittedMoves[i]];
      if (reply) {
        chess.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply.slice(4) || undefined });
      }
    }
  }

  // Get piece at fromSquare from replayed board
  const piece = chess.get(fromSquare as import("chess.js").Square);
  const pieceNames: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
  const pieceType = piece?.type ?? "p";
  const pieceName = pieceNames[pieceType] ?? "piece";

  // Get hint state for this puzzle
  const totalHintsUsed = hintCounts.get(puzzleId) ?? 0;
  const moveHintKey = `${puzzleId}:${validSubmittedMoves.length}`;
  const moveHintsUsed = moveHintLevels.get(moveHintKey) ?? 0;

  let hint: string;
  let hintLevel: "theme" | "from_square" = "theme";
  let remainingForMove: number;

  if (validSubmittedMoves.length === 0) {
    // First move (no moves submitted yet): theme, piece, square (3 hints total)
    if (!themeGiven.has(puzzleId)) {
      // First hint ever: theme
      hint = `Theme: ${found.puzzle.theme.replaceAll("_", " ")}`;
      hintLevel = "theme";
      themeGiven.add(puzzleId);
      remainingForMove = 2; // piece + square remain
    } else if (moveHintsUsed === 0) {
      // Second hint: piece on from-square
      hint = `Move the ${pieceName} on ${fromSquare}`;
      hintLevel = "from_square";
      moveHintLevels.set(moveHintKey, 1);
      remainingForMove = 1; // square remains
    } else if (moveHintsUsed === 1) {
      // Third hint: from and to square
      hint = `Play from ${fromSquare} to ${toSquare}.`;
      hintLevel = "from_square";
      moveHintLevels.set(moveHintKey, 2);
      remainingForMove = 0;
    } else {
      // No more hints for this move
      return null;
    }
  } else {
    // Later moves (submittedMoves is a valid prefix): piece, square (2 hints total)
    if (moveHintsUsed === 0) {
      // First hint for this move: piece
      hint = `Move the ${pieceName} on ${fromSquare}`;
      hintLevel = "from_square";
      moveHintLevels.set(moveHintKey, 1);
      remainingForMove = 1; // square remains
    } else if (moveHintsUsed === 1) {
      // Second hint for this move: square
      hint = `Play from ${fromSquare} to ${toSquare}.`;
      hintLevel = "from_square";
      moveHintLevels.set(moveHintKey, 2);
      remainingForMove = 0;
    } else {
      // No more hints for this move
      return null;
    }
  }

  // Update total hints used counter
  hintCounts.set(puzzleId, totalHintsUsed + 1);
  const newTotalHintsUsed = hintCounts.get(puzzleId) ?? 0;

  return { hint, hints_used: newTotalHintsUsed, hint_level: hintLevel, remaining_for_move: remainingForMove };
}

export function hintsUsed(puzzleId: string): number {
  return hintCounts.get(puzzleId) ?? 0;
}

export type SubmitResult = {
  attempt: Attempt;
  status: "incorrect" | "in_progress" | "correct" | "gave_up";
  engine_reply?: string;
  solution?: PuzzleSolution;
};

export function submitAttempt(
  puzzleId: string,
  body: { submitted_moves?: string[]; hints_used?: number; duration_ms?: number; give_up?: boolean },
): SubmitResult | null {
  const found = findPuzzle(puzzleId);
  if (!found || found.puzzle.verification_status !== "verified") return null;

  const submitted = body.submitted_moves ?? [];
  const hints = hintsUsed(puzzleId);
  const line = found.solution.solver_moves;
  const giveUp = body.give_up === true;

  const isPrefix =
    submitted.length <= line.length && submitted.every((move, index) => move === line[index]);
  const isFull = isPrefix && submitted.length === line.length && line.length > 0;

  let status: SubmitResult["status"];
  if (giveUp) status = "gave_up";
  else if (isFull) status = "correct";
  else if (isPrefix && submitted.length > 0) status = "in_progress";
  else status = "incorrect";

  const isCorrect = status === "correct";
  const reveal = isCorrect || status === "gave_up";
  if (reveal) hintCounts.delete(puzzleId);
  const engine_reply = status === "in_progress" ? found.solution.engine_replies[submitted[submitted.length - 1]] : undefined;

  const attempt: Attempt = {
    id: crypto.randomUUID(),
    puzzle_id: puzzleId,
    submitted_moves: submitted,
    is_correct: isCorrect,
    hints_used: hints,
    duration_ms: body.duration_ms ?? null,
    attempted_at: new Date().toISOString(),
    status,
    ...(engine_reply ? { engine_reply } : {}),
    ...(reveal
      ? { solution_json: { solver_moves: line, engine_replies: found.solution.engine_replies } }
      : {}),
  };

  return {
    attempt,
    status,
    ...(engine_reply ? { engine_reply } : {}),
    ...(reveal
      ? { solution: { solver_moves: line, engine_replies: found.solution.engine_replies } }
      : {}),
  };
}

export function isLegalPuzzleSubmission(puzzleId: string, submittedMoves: string[]): boolean {
  const found = findPuzzle(puzzleId);
  if (!found || found.puzzle.verification_status !== "verified") return true;
  const board = new Chess(found.puzzle.fen);
  const line = found.solution.solver_moves;
  const engineReplies = found.solution.engine_replies;
  for (let index = 0; index < submittedMoves.length; index += 1) {
    const raw = submittedMoves[index];
    let move;
    try {
      move = /^[a-h][1-8][a-h][1-8][nbrqk]?$/.test(raw)
        ? board.move({ from: raw.slice(0, 2), to: raw.slice(2, 4), promotion: raw.slice(4) || undefined })
        : board.move(raw);
    } catch {
      return false;
    }
    if (!move) return false;
    const canonical = `${move.from}${move.to}${move.promotion ?? ""}`;
    // Apply engine reply if this solver move has one and there are more solver moves
    if (index < line.length - 1) {
      const reply = engineReplies[canonical];
      if (reply) {
        try {
          const response = board.move({ from: reply.slice(0, 2), to: reply.slice(2, 4), promotion: reply.slice(4) || undefined });
          if (!response) return false;
        } catch {
          return false;
        }
      }
    }
  }
  return true;
}

export function puzzleGenerationForGame(gameId: string, userId: string): PuzzleGeneration {
  const job: Job = {
    id: crypto.randomUUID(),
    game_id: gameId,
    user_id: userId,
    status: "queued",
    progress: 0,
    job_type: "puzzle_verify",
    settings_json: {},
    created_at: new Date().toISOString(),
    mock: true,
  };
  return { candidate_count: 1, jobs: [job] };
}

export function debugCatalog(): {
  id: string;
  fen: string;
  side_to_move: "white" | "black";
  theme: string;
  difficulty: "easy" | "medium" | "hard";
  verification_status: string;
  solution: PuzzleSolution;
  expectedOutcome: CatalogEntry["expectedOutcome"];
}[] {
  return catalog.map((item) => ({
    id: item.puzzle.id,
    fen: item.puzzle.fen,
    side_to_move: item.puzzle.side_to_move,
    theme: item.puzzle.theme,
    difficulty: item.puzzle.difficulty,
    verification_status: item.puzzle.verification_status,
    solution: item.solution,
    expectedOutcome: item.expectedOutcome,
  }));
}
