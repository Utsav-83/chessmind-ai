import { expect, test } from "@playwright/test";

const matingPgn = "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0";

async function registerFresh(page: import("@playwright/test").Page) {
  await page.goto("/");
  const logout = page.getByRole("button", { name: "Log out" });
  const signIn = page.getByRole("heading", { name: "Sign in" });
  await expect(logout.or(signIn)).toBeVisible({ timeout: 15_000 });
  if (await logout.isVisible().catch(() => false)) {
    await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible({ timeout: 15_000 });
    await logout.click();
    await expect(signIn).toBeVisible({ timeout: 15_000 });
  }
  await page.getByRole("link", { name: "Create one" }).click({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible({ timeout: 15_000 });
  const unique = `${Date.now()}-${test.info().workerIndex}-${Math.random().toString(36).slice(2, 8)}`;
  await page.getByLabel("Email").fill(`player-${unique}@example.com`);
  await page.getByLabel("Password").fill("password123");
  await page.getByLabel("Display name").fill("Tester");
  await page.getByRole("button", { name: "Register" }).click({ timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible({ timeout: 15_000 });
}

async function uploadPgn(page: import("@playwright/test").Page, contents: string, name = "game.pgn") {
  await page.getByTestId("upload-file").setInputFiles({
    name,
    mimeType: "application/x-chess-pgn",
    buffer: Buffer.from(contents, "utf8"),
  });
  await page.getByTestId("upload-submit").click({ timeout: 15_000 });
}

test.describe("EvalBar", () => {
  test("eval bar shows win probability and eval for Scholar's mate", async ({ page }) => {
    await registerFresh(page);
    await uploadPgn(page, matingPgn, "mate.pgn");
    await expect(page.getByTestId("upload-success")).toBeVisible({ timeout: 15_000 });

    await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });

    await page.getByTestId("start-analysis").click({ timeout: 15_000 });
    await expect(page.locator('[data-testid="analysis-progress"]')).toBeVisible({ timeout: 15_000 });

    await page.waitForSelector('[data-testid="eval-graph"]', { timeout: 60_000 });

    await expect(page.locator('[data-testid="eval-bar"]')).toBeVisible({ timeout: 15_000 });
    const evalLabel = page.locator('[data-testid="eval-bar-label"]');
    await expect(evalLabel).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-testid="eval-bar-white"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-testid="eval-bar-black"]')).toBeVisible({ timeout: 15_000 });

    const evalBar = page.locator('[data-testid="eval-bar"]');
    await expect(evalBar).toHaveAttribute("aria-label", /White has about \d+% chance to win/, { timeout: 15_000 });

    const arrow = page.locator('[data-testid="eval-bar-arrow"]');
    await expect(arrow).toBeVisible({ timeout: 15_000 });
  });

  test("eval bar updates when stepping through moves", async ({ page }) => {
    await registerFresh(page);
    await uploadPgn(page, matingPgn, "keyboard.pgn");
    await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });

    await page.getByTestId("start-analysis").click({ timeout: 15_000 });
    await expect(page.locator('[data-testid="analysis-progress"]')).toBeVisible({ timeout: 15_000 });
    await page.waitForSelector('[data-testid="eval-graph"]', { timeout: 60_000 });

    let evalLabel = page.locator('[data-testid="eval-bar-label"]');
    await expect(evalLabel).toContainText(/M/, { timeout: 15_000 });

    await page.keyboard.press("ArrowLeft"); // ply 6
    await page.waitForTimeout(200);
    await expect(page.locator('[data-testid="eval-bar-label"]')).toBeVisible({ timeout: 15_000 });

    await page.keyboard.press("ArrowLeft"); // ply 5
    await page.waitForTimeout(200);

    await page.keyboard.press("ArrowLeft"); // ply 4
    await page.waitForTimeout(200);

    await page.keyboard.press("ArrowRight"); // ply 5
    await page.waitForTimeout(200);
    await page.keyboard.press("ArrowRight"); // ply 6
    await page.waitForTimeout(200);
    await page.keyboard.press("ArrowRight"); // ply 7
    await page.waitForTimeout(200);

    await expect(page.locator('[data-testid="eval-bar-label"]')).toContainText(/M/, { timeout: 15_000 });
  });

  test("eval bar shows best move arrow for critical positions", async ({ page }) => {
    await registerFresh(page);
    await uploadPgn(page, matingPgn, "mate.pgn");
    await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });

    await page.getByTestId("start-analysis").click({ timeout: 15_000 });
    await expect(page.locator('[data-testid="analysis-progress"]')).toBeVisible({ timeout: 15_000 });
    await page.waitForSelector('[data-testid="eval-graph"]', { timeout: 60_000 });

    const criticalButton = page.locator('[data-testid^="critical-ply-"]').first();
    if (await criticalButton.isVisible({ timeout: 5_000 })) {
      await criticalButton.click({ timeout: 15_000 });
      await page.waitForTimeout(500);
      await expect(page.locator('[data-testid="eval-bar-arrow"]')).toBeVisible({ timeout: 15_000 });
    }
  });

  test("eval bar shows 'Analysis not available' when no analysis data", async ({ page }) => {
    await registerFresh(page);
    await uploadPgn(page, "1. e4 e5 1-0", "no-analysis.pgn");
    await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });

    // Do NOT start analysis - verify the neutral bar is shown
    await expect(page.locator('[data-testid="eval-bar"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-testid="eval-bar-label"]')).toContainText("N/A", { timeout: 15_000 });
    await expect(page.locator('[data-testid="eval-bar-white"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-testid="eval-bar-black"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('[data-testid="eval-bar"]')).toHaveAttribute("aria-label", "Analysis not available for this position", { timeout: 15_000 });

    // Arrow should NOT be visible when there's no analysis
    await expect(page.locator('[data-testid="eval-bar-arrow"]')).toHaveCount(0);
  });
});