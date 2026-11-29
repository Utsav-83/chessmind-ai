import type { components } from "../api/schema";

export type Profile = components["schemas"]["Profile"];
export type Recommendation = components["schemas"]["Recommendation"];
export type MockPracticePlan = {
  explanation: string;
  checks: string[];
};
type MockRecommendation = Recommendation & { practice_plan: MockPracticePlan };

// Mock learning profile data
// Following D11: only user's own side counts, games without user_color excluded
// Recency weight = 0.5^(age_days/30), confidence = n/(n+5)
// Recommend only if n >= 3

const MOCK_THEME_STATS = {
  hanging_piece: {
    count: 4,
    confidence: 0.444, // 4/(4+5) = 0.444
    last_seen: "2026-10-15",
    accuracy_by_month: {
      "2026-08": 0.25,
      "2026-09": 0.50,
      "2026-10": 0.75,
    },
    puzzle_attempts: 8,
    puzzle_correct: 5,
  },
  fork: {
    count: 2,
    confidence: 0.286, // 2/(2+5) = 0.286
    last_seen: "2026-09-20",
    accuracy_by_month: {
      "2026-09": 0.50,
    },
    puzzle_attempts: 4,
    puzzle_correct: 2,
  },
  pin: {
    count: 3,
    confidence: 0.375, // 3/(3+5) = 0.375
    last_seen: "2026-10-05",
    accuracy_by_month: {
      "2026-09": 0.33,
      "2026-10": 0.67,
    },
    puzzle_attempts: 6,
    puzzle_correct: 3,
  },
  back_rank_mate: {
    count: 1,
    confidence: 0.167, // 1/(1+5) = 0.167
    last_seen: "2026-08-10",
    accuracy_by_month: {
      "2026-08": 0.0,
    },
    puzzle_attempts: 2,
    puzzle_correct: 0,
  },
  skewer: {
    count: 3,
    confidence: 0.375, // 3/(3+5) = 0.375
    last_seen: "2026-10-20",
    accuracy_by_month: {
      "2026-09": 0.40,
      "2026-10": 0.60,
    },
    puzzle_attempts: 5,
    puzzle_correct: 3,
  },
  mate_in_n: {
    count: 4,
    confidence: 0.444, // 4/(4+5) = 0.444
    last_seen: "2026-10-25",
    accuracy_by_month: {
      "2026-09": 0.50,
      "2026-10": 0.70,
    },
    puzzle_attempts: 6,
    puzzle_correct: 4,
  },
  discovered_attack: {
    count: 2,
    confidence: 0.286, // 2/(2+5) = 0.286
    last_seen: "2026-10-18",
    accuracy_by_month: {
      "2026-10": 0.50,
    },
    puzzle_attempts: 4,
    puzzle_correct: 2,
  },
  deflection: {
    count: 2,
    confidence: 0.286, // 2/(2+5) = 0.286
    last_seen: "2026-10-22",
    accuracy_by_month: {
      "2026-10": 0.40,
    },
    puzzle_attempts: 5,
    puzzle_correct: 2,
  },
  endgame: {
    count: 0,
    confidence: 0,
    last_seen: null,
    accuracy_by_month: {},
    puzzle_attempts: 0,
    puzzle_correct: 0,
  },
};

const MOCK_CONFIDENCE = {
  hanging_piece: 0.444,
  fork: 0.286,
  pin: 0.375,
  back_rank_mate: 0.167,
  skewer: 0.375,
  mate_in_n: 0.444,
  discovered_attack: 0.286,
  deflection: 0.286,
  endgame: 0,
};

const MOCK_RECOMMENDATIONS: MockRecommendation[] = [
  {
    id: "r1111111-1111-4111-8111-111111111111",
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    puzzle_id: "55555555-5555-4555-8555-000000000001",
    theme: "hanging_piece",
    reason: "You missed 4 hanging pieces in your last 10 games. Practice spawning unprotected pieces.",
    priority: 1,
    status: "pending",
    practice_plan: {
      explanation: "A hanging piece is left undefended or attacked more times than it is protected. Practice spotting loose pieces before committing to your own move.",
      checks: [
        "Before each move, list your unprotected pieces and the opponent's.",
        "For every attacked piece, count the attackers and defenders.",
        "After choosing a move, ask what the opponent can capture for free.",
      ],
    },
  },
  {
    id: "r2222222-2222-4222-8222-222222222222",
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    puzzle_id: "55555555-5555-4555-8555-000000000002",
    theme: "pin",
    reason: "3 pin opportunities missed. Confidence is moderate (38%).",
    priority: 2,
    status: "pending",
    practice_plan: {
      explanation: "A pin is an attack along a line where moving the front piece exposes a more valuable piece or the king behind it. Look for bishops, rooks, or queens aligned with two enemy pieces.",
      checks: [
        "Scan files, ranks, and diagonals for an attacker lined up with two pieces.",
        "Ask whether the front piece can safely move, and what it would expose.",
        "Check whether you can add another attacker to the pinned piece.",
      ],
    },
  },
  {
    id: "r3333333-3333-4333-8333-333333333333",
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    puzzle_id: null,
    theme: "fork",
    reason: "Only 2 forks found (confidence 29%). More games needed for reliable recommendation.",
    priority: 3,
    status: "pending",
    practice_plan: {
      explanation: "A fork is one move that attacks two or more targets at once. Knights, pawns, and queens often create forks against a king and another valuable piece.",
      checks: [
        "After each candidate move, list every piece it attacks.",
        "Look for checks that also attack a queen, rook, or loose piece.",
        "Check whether the opponent can save both targets in one move.",
      ],
    },
  },
  {
    id: "r4444444-4444-4444-8444-444444444444",
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    puzzle_id: "05zkW",
    theme: "skewer",
    reason: "3 skewer opportunities missed. Confidence is moderate (38%).",
    priority: 4,
    status: "pending",
    practice_plan: {
      explanation: "A skewer attacks a valuable piece along a line, forcing it to move and exposing a less valuable piece behind it. Like a pin but the more valuable piece is in front.",
      checks: [
        "Scan files, ranks, and diagonals for an attacker lined up with two pieces where the more valuable one is in front.",
        "After the front piece moves, what can you capture behind it?",
        "Check if you can create a skewer by moving your attacker to the right line.",
      ],
    },
  },
  {
    id: "r5555555-5555-4555-8555-555555555555",
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    puzzle_id: "05W1D",
    theme: "mate_in_n",
    reason: "4 mate-in-N patterns found. Confidence is growing (44%).",
    priority: 5,
    status: "pending",
    practice_plan: {
      explanation: "Mate in N means forcing checkmate in a specific number of moves. Look for forcing sequences: checks, captures, and threats that limit the opponent's replies.",
      checks: [
        "List all checks and forcing moves in the position.",
        "For each check, see if the opponent has only one legal reply.",
        "Calculate 2-3 moves ahead: can you maintain the forcing sequence?",
      ],
    },
  },
  {
    id: "r6666666-6666-4666-8666-666666666666",
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    puzzle_id: "0CM0F",
    theme: "discovered_attack",
    reason: "2 discovered attack opportunities missed. Confidence is low (29%).",
    priority: 6,
    status: "pending",
    practice_plan: {
      explanation: "A discovered attack occurs when moving one piece reveals an attack by another piece behind it. The moving piece often creates a secondary threat (like a check or capture).",
      checks: [
        "Look for pieces lined up on the same file, rank, or diagonal with an enemy target behind a friendly piece.",
        "Can the front piece move with a threat (check, capture, or attack)?",
        "After the discovered attack, does the opponent have to respond to both threats?",
      ],
    },
  },
  {
    id: "r7777777-7777-4777-8777-777777777777",
    user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    puzzle_id: "0FJ9d",
    theme: "deflection",
    reason: "2 deflection opportunities missed. Confidence is low (29%).",
    priority: 7,
    status: "pending",
    practice_plan: {
      explanation: "Deflection sacrifices a piece to lure an enemy defender away from a key square or piece. The defender is forced to move or capture, leaving something vulnerable.",
      checks: [
        "Identify which enemy piece is defending a critical target (king, mate threat, or valuable piece).",
        "Can you sacrifice a piece to force that defender to move or capture?",
        "After the deflection, what new threat becomes possible?",
      ],
    },
  },
];

const EMPTY_RECOMMENDATIONS: Recommendation[] = [];

const EMPTY_PROFILE: Profile = {
  user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  theme_stats_json: {},
  confidence_json: {},
  updated_at: new Date().toISOString(),
  recommendations: [],
};

const mockProfile: Profile = {
  user_id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  theme_stats_json: MOCK_THEME_STATS,
  confidence_json: MOCK_CONFIDENCE,
  updated_at: new Date().toISOString(),
  recommendations: MOCK_RECOMMENDATIONS as unknown as Profile["recommendations"],
};

let useEmptyProfile = false;

export function getLearningProfile(): Profile {
  return useEmptyProfile ? EMPTY_PROFILE : mockProfile;
}

export function getLearningRecommendations(): Recommendation[] {
  return useEmptyProfile ? EMPTY_RECOMMENDATIONS : MOCK_RECOMMENDATIONS;
}

export function setEmptyProfile(empty: boolean) {
  useEmptyProfile = empty;
}

export function isEmptyProfile(): boolean {
  return useEmptyProfile;
}
