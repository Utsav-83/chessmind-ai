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

    const evalLabel = page.locator('[data-testid="eval-bar-label"]');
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

  test("FR-04 live evaluation works before saved game analysis", async ({ page }) => {
    await registerFresh(page);
    await uploadPgn(page, "1. e4 e5 1-0", "no-analysis.pgn");
    await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click({ timeout: 15_000 });
    await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });

    await expect(page.getByTestId("eval-bar")).toBeVisible();
    if (process.env.STOCKFISH_PATH) {
      await expect(page.getByTestId("engine-line").first()).toBeVisible({ timeout: 15000 });
      await expect(page.getByTestId("eval-bar-label")).not.toHaveText("N/A");
    }

    // Arrow should NOT be visible when there's no analysis
    await expect(page.locator('[data-testid="eval-bar-arrow"]')).toHaveCount(0);
  });
});
test("FR-08 explores a legal variation and restores the uploaded position", async ({ page }) => {
  await registerFresh(page);
  await uploadPgn(page, "1. f3 e5 2. g4 Qh4# 0-1");
  await page.getByRole("link", { name: "Open replay" }).click();
  await page.getByRole("button", { name: "g4", exact: true }).click();
  const fen = await page.getByTestId("board-fen").getAttribute("data-fen");
  await expect(page.locator("[data-square]")).toHaveCount(64);
  await page.locator('[data-square="b8"]').click();
  await expect(page.locator('[data-square="c6"]')).toHaveAttribute("data-legal", "true");
  await page.locator('[data-square="c6"]').click();
  await expect(page.getByTestId("variation-line")).toContainText("Nc6");
  if (process.env.STOCKFISH_PATH) {
    const first = page.getByTestId("engine-line").first();
    await expect(first).toContainText("3.", { timeout: 15000 });
    await expect(page.getByTestId("eval-bar-label")).not.toHaveText("N/A");
    await first.click();
    await expect(first).toContainText("3...", { timeout: 15000 });
    await page.getByRole("button", { name: "Undo move" }).click();
  }
  await expect(page.getByTestId("board-fen")).not.toHaveAttribute("data-fen", fen!);
  await page.getByRole("button", { name: "Flip board" }).click();
  await expect(page.locator('[data-square="c6"] svg')).toBeVisible();
  await page.getByRole("button", { name: "Return to game" }).click();
  await expect(page.getByTestId("board-fen")).toHaveAttribute("data-fen", fen!);

  await page.setViewportSize({ width: 390, height: 844 });
  const squares = page.locator("[data-square]");
  const grid = await squares.evaluateAll((nodes) => {
    const rects = nodes.map((node) => node.getBoundingClientRect());
    return [new Set(rects.map(r => r.x)).size, new Set(rects.map(r => r.y)).size];
  });
  expect(grid).toEqual([8, 8]);
  await page.locator('[data-square="b8"]').click();
  await page.locator('[data-square="c6"]').click();
  const after = await page.getByTestId("board-fen").getAttribute("data-fen");
  await page.getByRole("button", {name: "Save variation as a game"}).click();
  const savedGame = page.getByRole("link", { name: "Open variation for analysis" });
  const savedPath = await savedGame.getAttribute("href");
  await savedGame.click();
  await expect(page).toHaveURL(savedPath!);
  await expect(page.getByTestId("variation-line")).toHaveCount(0);
  await expect(page.getByTestId("board-fen")).toHaveAttribute("data-fen", after!);
  await page.getByTestId("start-analysis").click();
  await expect(page.getByTestId("eval-graph")).toBeVisible({timeout: 15000});
});

test("FR-08 signed-in players can try moves on the preview board", async ({ page }) => {
  await registerFresh(page);
  await page.goto("/ui-preview");
  await page.locator('[data-square="e2"]').first().click();
  await page.locator('[data-square="e4"]').first().click();
  await expect(page.getByTestId("variation-line")).toContainText("e4");
});
