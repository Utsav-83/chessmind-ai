import type { components } from "../api/schema";

type Evaluation = components["schemas"]["Evaluation"];

const K = 0.00368208;

/** D4 win probability from White's evaluation. */
export function winProbability(evaluation: Evaluation): number {
  if (typeof evaluation.mate_in === "number") {
    return evaluation.mate_in > 0 ? 100 : 0;
  }
  const cp = typeof evaluation.cp === "number" ? evaluation.cp : 0;
  return 50 + 50 * (2 / (1 + Math.exp(-K * cp)) - 1);
}
