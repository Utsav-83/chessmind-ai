import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const foolMatePgn = '[Event "Tutorial game"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1';

async function registerFresh(page: import("@playwright/test").Page) {
  await page.goto("/");
  const logout = page.getByRole("button", { name: "Log out" });
  const signIn = page.getByRole("heading", { name: "Sign in" });
  await expect(logout.or(signIn)).toBeVisible();
  if (await logout.isVisible().catch(() => false)) {
    await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible();
    await logout.click();
    await expect(signIn).toBeVisible();
  }
  await page.getByRole("link", { name: "Create one" }).click();
  await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
  const unique = `${Date.now()}-${test.info().workerIndex}-${Math.random().toString(36).slice(2, 8)}`;
  await page.getByLabel("Email").fill(`explainer-${unique}@example.com`);
  await page.getByLabel("Password").fill("password123");
  await page.getByLabel("Display name").fill("Explainer");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible();
}

async function uploadAnalyze(page: import("@playwright/test").Page, contents: string, name: string) {
  await page.getByTestId("upload-file").setInputFiles({
    name,
    mimeType: "application/x-chess-pgn",
    buffer: Buffer.from(contents, "utf8"),
  });
  await page.getByTestId("upload-submit").click();
  await expect(page.getByTestId("upload-success")).toBeVisible();
  await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click();
  await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("start-analysis").click();
  await expect(page.getByTestId("analysis-report")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("explanation-panel")).toBeVisible();
  await expect(page.getByTestId("explanation-item-valid")).toBeVisible({ timeout: 15_000 });
}

test("FR-07/NFR-09 each validation status renders; Retry on failed works", async ({ page }) => {
  await registerFresh(page);
  await uploadAnalyze(page, foolMatePgn, "statuses.pgn");

  await expect(page.getByTestId("explanation-item-valid")).toBeVisible();
  await expect(page.getByTestId("explanation-item-regenerated")).toBeVisible();
  await expect(page.getByTestId("explanation-item-failed")).toBeVisible();
  await expect(page.getByTestId("explanation-item-fallback")).toBeVisible();

  await page.getByTestId("explanation-item-failed").click();
  await expect(page.getByTestId("explanation-status-failed")).toBeVisible();
  await expect(page.getByTestId("explanation-trace")).toContainText("failed");
  await expect(page.getByTestId("explanation-engine-facts")).toBeVisible();
  await expect(page.getByTestId("explanation-coaching")).toBeVisible();

  await page.getByTestId("retry-explanation").click();
  await expect(page.getByTestId("explanation-status-regenerated")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("explanation-item-failed")).toHaveCount(0);
  await expect(page.getByTestId("explanation-trace")).toContainText("regenerated");

  await page.getByTestId("explanation-item-fallback").click();
  await expect(page.getByTestId("fallback-template-mark")).toBeVisible();
  await expect(page.getByTestId("explanation-status-fallback")).toBeVisible();
});

test("FR-17 coach reference jumps the board; out-of-scope shows insufficient evidence", async ({ page }) => {
  await registerFresh(page);
  await uploadAnalyze(page, foolMatePgn, "coach.pgn");

  await page.getByLabel("Coach question").fill("Why was g4 a mistake in this game?");
  await page.getByTestId("coach-ask").click();
  await expect(page.getByTestId("coach-answer")).toBeVisible({ timeout: 10_000 });

  const jump = page.getByTestId("coach-reference-3");
  await expect(jump).toBeVisible();
  await jump.click();
  await expect(page.locator('button[data-ply="3"]')).toHaveAttribute("aria-current", "true");

  await page.getByLabel("Coach question").fill("What is my FIDE rating?");
  await page.getByTestId("coach-ask").click();
  await expect(page.getByTestId("coach-insufficient")).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId("coach-insufficient")).toContainText("Missing:");
});

test("NFR-10 axe-core reports no critical or serious violations with explanations open", async ({ page }) => {
  await registerFresh(page);
  await uploadAnalyze(page, foolMatePgn, "axe-explain.pgn");
  await page.getByTestId("explanation-item-failed").click();
  await expect(page.getByTestId("explanation-detail")).toBeVisible();

  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
  expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
});
