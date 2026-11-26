import type { components } from "../api/schema";
import { hasCompletedAnalysis, positionsForGame } from "./analysis";

type Game = components["schemas"]["Game"];
type PositionAnalysis = components["schemas"]["PositionAnalysis"];
export type Explanation = components["schemas"]["Explanation"];
export type CoachReply = { answer: string; insufficient_evidence: boolean; references?: string[]; mock: true };

const STATUS_BY_PLY = ["valid", "regenerated", "failed", "fallback"] as const;

type StoredExplanation = Explanation & { game_id: string; ply: number };

const store = new Map<string, StoredExplanation>();

export function plyFromPositionId(positionId: string): number {
  return Number(positionId.slice(-12));
}

export function explanationIdFor(positionId: string): string {
  return `66666666-6666-4466-8666-${positionId.slice(-12)}`;
}

function formatEval(value: components["schemas"]["Evaluation"]): string {
  if (typeof value.mate_in === "number") return value.mate_in > 0 ? `M${value.mate_in}` : `-M${Math.abs(value.mate_in)}`;
  return `${((value.cp ?? 0) / 100).toFixed(2)}`;
}

function coachingFor(position: PositionAnalysis, status: string): Explanation["explanation_json"]["coaching"] {
  const played = position.played_move ?? "?";
  const best = position.best_move ?? "?";
  const pv = (position.pv ?? []).join(" ");
  if (status === "failed") {
    return {
      summary: "Explanation generation failed for this move.",
      error: "MOCK_LLM_TIMEOUT: provider did not return a grounded answer.",
      retryable: true,
    };
  }
  if (status === "fallback") {
    return {
      summary: `Template: ${played} was played here. The engine preferred ${best}.`,
      reason_played_move_is_weak: "Template text is used when the model cannot be validated.",
      best_move_idea: `Prefer the engine line starting with ${best}.`,
      concept: "template_fallback",
      confidence: "low",
      caveats: "Deterministic template — not a model-generated explanation.",
      is_template: true,
    };
  }
  const suffix = status === "regenerated" ? " (regenerated after validation feedback)" : "";
  return {
    summary: `${played} allows a concrete problem; the engine answer is ${best} with PV ${pv}.${suffix}`,
    reason_played_move_is_weak: `${played} loses about ${position.eval_loss ?? 0} centipawns versus the best try.`,
    best_move_idea: `The engine line ${pv} keeps the initiative.`,
    concept: position.is_critical ? "critical_moment" : "move_quality",
    pv_explanation: `Principal variation after ${played}: ${pv} (label ${position.label}).`,
    confidence: position.is_critical ? "high" : "medium",
    caveats: "Grounded in the engine packet for this ply only.",
  };
}

function publicExplanation(stored: StoredExplanation): Explanation {
  const explanation = { ...stored } as Partial<StoredExplanation>;
  delete explanation.game_id;
  delete explanation.ply;
  return explanation as Explanation;
}

function buildExplanation(position: PositionAnalysis, gameId: string): StoredExplanation {
  const status = STATUS_BY_PLY[(position.ply - 1) % STATUS_BY_PLY.length] ?? "valid";
  return {
    id: explanationIdFor(position.id),
    position_analysis_id: position.id,
    game_id: gameId,
    ply: position.ply,
    model_name: status === "fallback" ? "MOCK Template" : "MOCK Coach",
    prompt_version: status === "fallback" ? "template-v1" : "mock-v1",
    explanation_json: {
      engine_facts: {
        played_move: position.played_move ?? null,
        best_move: position.best_move ?? null,
        pv: position.pv ?? [],
        eval_before: formatEval(position.eval_before),
        eval_after: formatEval(position.eval_after),
        eval_loss: position.eval_loss ?? null,
        label: position.label,
        ply: position.ply,
      },
      coaching: coachingFor(position, status),
    },
    validation_status: status,
  };
}

function selectExplained(positions: PositionAnalysis[]): PositionAnalysis[] {
  const explainable = positions.filter((item) => item.ply > 0 && item.played_move != null);
  const criticals = explainable.filter((item) => item.is_critical);
  const worstOthers = explainable
    .filter((item) => !item.is_critical)
    .sort((a, b) => (b.eval_loss ?? 0) - (a.eval_loss ?? 0))
    .slice(0, 8);
  const chosen = new Set([...criticals, ...worstOthers]);
  return explainable.filter((item) => chosen.has(item));
}

export function explanationsForGame(game: Game): Explanation[] {
  if (!hasCompletedAnalysis(game.id)) return [];
  const positions = selectExplained(positionsForGame(game));
  return positions.map((position) => {
    const cached = store.get(position.id);
    if (cached && cached.game_id === game.id) return publicExplanation(cached);
    const created = buildExplanation(position, game.id);
    store.set(position.id, created);
    return publicExplanation(created);
  });
}

export function explanationGameId(explanationId: string): string | null {
  for (const stored of store.values()) {
    if (stored.id === explanationId) return stored.game_id;
  }
  return null;
}

export function retryExplanationById(explanationId: string): Explanation | null {
  for (const stored of store.values()) {
    if (stored.id !== explanationId) continue;
    if (stored.validation_status === "failed") {
      stored.validation_status = "regenerated";
      stored.model_name = "MOCK Coach retry";
      stored.prompt_version = "mock-v1-retry";
      stored.explanation_json = {
        ...stored.explanation_json,
        coaching: {
          summary: `Regenerated: ply ${stored.ply} explanation is grounded after one retry.`,
          retry: true,
          confidence: "medium",
          caveats: "Produced after feeding validator errors back to the model.",
        },
      };
    }
    return publicExplanation(stored);
  }
  return null;
}

const OUT_OF_SCOPE =
  /(rating|elo\b|fide|world champion|weather|download stockfish|chess\.com|lichess|politics|who is the best player|history of chess|stock price)/i;

export const INSUFFICIENT_PREFIX = "Insufficient evidence:";

export function coachReply(gameId: string, message: string): CoachReply {
  const trimmed = message.trim();
  if (OUT_OF_SCOPE.test(trimmed)) {
    return {
      answer: `${INSUFFICIENT_PREFIX} the question is outside this game's verified analysis. Missing: move-by-move engine context, a named ply, and a coaching theme from this position. Ask about a move you played, a better idea, or why a label was applied.`,
      insufficient_evidence: true,
      references: [],
      mock: true,
    };
  }

  const forGame = [...store.values()].filter((item) => item.game_id === gameId);
  if (forGame.length === 0) {
    return {
      answer: `${INSUFFICIENT_PREFIX} analysis for this game has not completed. Missing: engine labels, best moves, and evaluation changes. Run analysis first, then ask again.`,
      insufficient_evidence: true,
      references: [],
      mock: true,
    };
  }

  const pick =
    forGame.find((item) => item.validation_status === "failed") ??
    forGame.find((item) => item.ply === 3) ??
    forGame[0];
  const facts = (pick.explanation_json.engine_facts ?? {}) as Record<string, unknown>;
  return {
    answer: `From this game's packet: ply ${pick.ply} played ${String(facts.played_move ?? "?")} and the engine preferred ${String(facts.best_move ?? "?")} (PV ${(Array.isArray(facts.pv) ? facts.pv : []).join(" ")}). Focus on that idea before expanding to other openings.`,
    insufficient_evidence: false,
    references: [String(pick.ply)],
    mock: true,
  };
}
