import { games, job, positions, profile, puzzle, user } from "./fixtures";

const fixtureExplanationJson = {
  engine_facts: { played_move: "e4", best_move: "e4", pv: ["e4", "e5"], eval_before: "0.00", eval_after: "0.30", eval_loss: 0, label: "best", ply: 1 },
  coaching: { summary: "Mock explanation: e4 controls the center.", caveats: "Grounded in the engine packet for this ply only." },
};

export const mockResponses: { schema: string; value: unknown }[] = [
  { schema: "Health", value: { status: "ok", database: "mock", worker_heartbeat_age_seconds: 3 } },
  { schema: "Me", value: { user } },
  { schema: "Game", value: games[0] },
  { schema: "GamePage", value: { items: games, pagination: { page: 1, page_size: 20, total: 2 } } },
  { schema: "Job", value: job },
  { schema: "PositionList", value: positions },
  { schema: "ExplanationPage", value: { items: [{ id: "66666666-6666-4666-8666-666666666666", position_analysis_id: positions[0].id, model_name: "MOCK Coach", prompt_version: "mock-v1", explanation_json: fixtureExplanationJson, validation_status: "mock_valid" }], pagination: { page: 1, page_size: 20, total: 1 } } },
  { schema: "Explanation", value: { id: "66666666-6666-4666-8666-666666666666", position_analysis_id: positions[0].id, model_name: "MOCK Coach", prompt_version: "mock-v1", explanation_json: fixtureExplanationJson, validation_status: "mock_valid" } },
  { schema: "CoachReply", value: { answer: "MOCK: e4 claims space in the center in this fixture position.", insufficient_evidence: false, references: [String(positions[0].ply)], mock: true } },
  { schema: "CandidateList", value: [{ id: "77777777-7777-4777-8777-777777777777", source_name: "MOCK fixture dataset", source_ref: "mock:city-open-2026", white: "Leah Chen", black: "Sam Rivera", event: "City Open", played_at: "2026-10-19", round: "5", result: "1/2-1/2", pgn_ref: "mock:city-open-2026" }] },
  { schema: "Puzzle", value: puzzle },
  { schema: "Hint", value: { hint: "MOCK hint: capture the undefended queen with your rook." } },
  { schema: "Attempt", value: { id: "88888888-8888-4888-8888-888888888888", puzzle_id: puzzle.id, submitted_moves: ["a6b6"], is_correct: true, hints_used: 0, duration_ms: 12000, attempted_at: "2026-11-11T08:00:00Z" } },
  { schema: "Profile", value: profile },
  { schema: "RecommendationList", value: [] }
];
