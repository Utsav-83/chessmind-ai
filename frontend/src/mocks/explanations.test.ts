import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import type { components } from "../api/schema";
import { coachReply, explanationIdFor, explanationsForGame, retryExplanationById } from "./explanations";
import { startAnalysisJob, tickAnalysisJob } from "./analysis";
import { games } from "./fixtures";

type Game = components["schemas"]["Game"];

const foolMate: Game = {
  ...games[0],
  id: "99999999-9999-4999-8999-999999999999",
  pgn_text: '[Event "Fool"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1',
};

function completeAnalysis(game: Game) {
  const job = startAnalysisJob(game);
  vi.setSystemTime(Date.now() + 2000);
  const ticked = tickAnalysisJob(job.id);
  expect(ticked?.status).toBe("completed");
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-15T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("explanations mock", () => {
  it("returns no explanations before analysis completes", () => {
    expect(explanationsForGame(foolMate)).toEqual([]);
  });

  it("covers all four validation statuses after analysis", () => {
    completeAnalysis(foolMate);
    const items = explanationsForGame(foolMate);
    expect(items).toHaveLength(4);
    const statuses = new Set(items.map((item) => item.validation_status));
    expect([...statuses].sort()).toEqual(["failed", "fallback", "regenerated", "valid"]);
    for (const item of items) {
      expect(item.explanation_json.engine_facts).toBeTruthy();
      expect(item.explanation_json.coaching).toBeTruthy();
      expect(item.position_analysis_id.startsWith("44444444-")).toBe(true);
    }
  });

  it("retries a failed explanation to regenerated", () => {
    completeAnalysis(foolMate);
    const items = explanationsForGame(foolMate);
    const failed = items.find((item) => item.validation_status === "failed");
    expect(failed).toBeTruthy();
    const retried = retryExplanationById(failed!.id);
    expect(retried?.validation_status).toBe("regenerated");
    expect(retried?.model_name).toContain("retry");
    const after = explanationsForGame(foolMate);
    expect(after.find((item) => item.id === failed!.id)?.validation_status).toBe("regenerated");
  });

  it("derives a stable explanation id from the position id", () => {
    expect(explanationIdFor("44444444-4444-4444-8444-000000000003")).toBe("66666666-6666-4466-8666-000000000003");
  });
});

describe("coach mock", () => {
  it("answers in-scope questions with a ply reference after analysis", () => {
    completeAnalysis(foolMate);
    explanationsForGame(foolMate);
    const reply = coachReply(foolMate.id, "Why was g4 a mistake?");
    expect(reply.references?.length).toBeGreaterThan(0);
    expect(reply.answer).not.toMatch(/^Insufficient evidence:/);
    expect(Number(reply.references![0])).toBeGreaterThan(0);
  });

  it("marks out-of-scope questions as insufficient evidence", () => {
    const reply = coachReply(foolMate.id, "What is my FIDE rating?");
    expect(reply.answer.startsWith("Insufficient evidence:")).toBe(true);
    expect(reply.references).toEqual([]);
  });
});
