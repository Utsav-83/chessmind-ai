import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

async function registerFresh(page: import("@playwright/test").Page) {
  await page.goto("/");
  const logout = page.getByRole("button", { name: "Log out" });
  const signIn = page.getByRole("heading", { name: "Sign in" });
  await expect(logout.or(signIn)).toBeVisible();
  if (await logout.isVisible().catch(() => false)) {
    await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible({ timeout: 15_000 });
    await logout.click();
    await expect(signIn).toBeVisible();
  }
  await page.getByRole("link", { name: "Create one" }).click();
  await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
  const unique = `${Date.now()}-${test.info().workerIndex}-${Math.random().toString(36).slice(2, 8)}`;
  await page.getByLabel("Email").fill(`puzzler-${unique}@example.com`);
  await page.getByLabel("Password").fill("password123");
  await page.getByLabel("Display name").fill("Puzzler");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible({ timeout: 15_000 });
}

async function openPuzzles(page: import("@playwright/test").Page) {
  await page.getByRole("link", { name: "Puzzles", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Puzzles", level: 1 })).toBeVisible();
  await expect(page.getByTestId("puzzle-objective")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("puzzle-theme")).toContainText(/back rank mate/i, { timeout: 15_000 });
}

test("FR-13 wrong move gives feedback and records an incorrect attempt", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  const objective = page.getByTestId("puzzle-objective");
  const moveInput = page.getByTestId("puzzle-move-input");
  const submitButton = page.getByTestId("puzzle-move-submit");
  await expect(objective).toBeVisible();
  await expect(moveInput).toBeEnabled();
  await moveInput.fill("a1a7");
  await expect(moveInput).toHaveValue("a1a7");
  await expect(submitButton).toBeEnabled();
  await submitButton.click();

  await expect(page.getByTestId("puzzle-feedback")).toContainText("Incorrect", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-attempt")).toBeVisible();
  await expect(page.getByTestId("puzzle-attempt")).toContainText("false");
  await expect(page.getByTestId("puzzle-attempt")).toContainText("a1a7");
  await expect(page.getByTestId("puzzle-solution")).toHaveCount(0);
});

test("FR-13 hint increments hints_used; solving shows the solution", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  // Hint 1: Theme
  const [res1] = await Promise.all([
    page.waitForResponse((response) => response.url().includes("hint")),
    page.getByTestId("puzzle-hint").click(),
  ]);
  console.log("First puzzle hint response", res1.status(), await res1.text());
  expect(res1.ok()).toBeTruthy();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Theme:");

  // Hint 2: piece + from-square
  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Move the");

  await expect(page.getByTestId("puzzle-board").locator("line")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Analyze puzzle" })).toHaveCount(0);

  // Hint 3: from and to square
  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Play from");
  await expect(page.getByTestId("puzzle-hint-text")).toContainText(" to ");

  await expect(page.getByTestId("puzzle-board").locator("line")).toHaveCount(1);
  // After 3 hints, button should be disabled and "No more hints for this move" line appears
  await expect(page.getByTestId("puzzle-hint")).toBeDisabled();
  await expect(page.getByTestId("puzzle-hint-exhausted")).toContainText("No more hints for this move");

  await page.getByTestId("puzzle-move-input").fill("a1a8");
  await page.getByTestId("puzzle-move-submit").click();

  await expect(page.getByTestId("puzzle-feedback")).toContainText("solved", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-hints-used")).toHaveText("3");
  const savedMs = await page.getByTestId("puzzle-attempt").getByText("Time (ms)", {exact:true}).locator("..").locator("dd").innerText();
  await expect(page.getByTestId("puzzle-status")).toContainText("Solved in " + savedMs + " ms");
  await expect(page.getByTestId("puzzle-solution")).toContainText("Ra8#");
  await expect(page.getByTestId("puzzle-board").locator("line")).toHaveCount(0);
  await page.getByRole("button", { name: "Analyze puzzle" }).click();
  await expect(page.getByTestId("eval-bar")).toBeVisible();
  if (process.env.STOCKFISH_PATH) {
    await expect(page.getByTestId("engine-line").first()).toContainText("Ra8#", { timeout: 15000 });
    await expect(page.getByTestId("eval-bar-label")).toHaveText("M1");
  }
  await page.locator('[data-square="a1"]').click();
  await page.locator('[data-square="a7"]').click();
  await expect(page.getByTestId("variation-line")).toContainText("Ra7");
  if (process.env.STOCKFISH_PATH) {
    await expect(page.getByTestId("engine-line").first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId("eval-bar-label")).not.toHaveText("M1");
  }
  await page.getByRole("button", { name: "Undo move" }).click();
  await expect(page.getByTestId("variation-line")).toHaveCount(0);
  await page.locator('[data-square="a1"]').click();
  await page.locator('[data-square="a8"]').click();
  await expect(page.getByRole("heading", { name: "Checkmate" })).toBeVisible();
  await expect(page.getByTestId("eval-bar")).toHaveAttribute("aria-label", "White has about 100% chance to win");
});

test("FR-13 no response before completion contains the solution", async ({ page }) => {
  await registerFresh(page);

  const leaked: string[] = [];
  const pendingResponseChecks: Promise<void>[] = [];
  let beforeCompletion = true;
  function containsSolutionData(value: unknown): boolean {
    if (Array.isArray(value)) return value.some(containsSolutionData);
    if (value === null || typeof value !== "object") return false;
    return Object.entries(value).some(
      ([key, child]) =>
        key === "solver_moves" ||
        key === "engine_replies" ||
        (key === "solution_json" && child !== null) ||
        containsSolutionData(child),
    );
  }

  page.on("response", async (response) => {
    if (!beforeCompletion) return;
    if (!new URL(response.url()).pathname.startsWith("/api/")) return;
    pendingResponseChecks.push((async () => {
      let text: string;
      try {
        text = await response.text();
      } catch {
        return;
      }

      let leakFound = text.includes("a1a8");
      try {
        leakFound ||= containsSolutionData(JSON.parse(text));
      } catch {
        // Non-JSON responses are still checked above for the known solution move.
      }
      if (leakFound) leaked.push(`${response.request().method()} ${response.url()}`);
    })());
  });

  await openPuzzles(page);

  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toBeVisible();

  await page.getByTestId("puzzle-move-input").fill("a1a7");
  await page.getByTestId("puzzle-move-submit").click();
  await expect(page.getByTestId("puzzle-feedback")).toContainText("Incorrect", { timeout: 10_000 });

  await Promise.all(pendingResponseChecks);
  expect(leaked, JSON.stringify(leaked)).toEqual([]);

  beforeCompletion = false;
  await page.getByTestId("puzzle-move-input").fill("a1a8");
  await page.getByTestId("puzzle-move-submit").click();
  await expect(page.getByTestId("puzzle-solution")).toBeVisible({ timeout: 10_000 });
});

test("NFR-10 keyboard-only flow solves the puzzle", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  await page.getByTestId("puzzle-move-input").focus();
  await page.getByTestId("puzzle-move-input").fill("a1a8");
  await page.getByTestId("puzzle-move-input").press("Enter");

  await expect(page.getByTestId("puzzle-feedback")).toContainText("solved", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-solution")).toBeVisible();
});

test("FR-13 multi-move puzzle applies the engine reply", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  const theme = page.getByTestId("puzzle-theme");
  await expect(theme).toContainText(/back rank mate/i);
  await page.getByTestId("puzzle-move-input").fill("a1a8");
  await page.getByTestId("puzzle-move-submit").click();
  await expect(page.getByTestId("puzzle-feedback")).toContainText("solved", { timeout: 10_000 });
  await page.getByTestId("puzzle-next").click();
  await expect(theme).toContainText(/mate in n/i, { timeout: 10_000 });

  await page.getByTestId("puzzle-move-input").fill("Nf6+");
  await page.getByTestId("puzzle-move-submit").click();
  await expect(page.getByTestId("puzzle-feedback")).toContainText("Engine replied", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-move-input")).toBeEnabled();

  await page.getByRole("button", { name: "Previous move" }).click();
  await expect(page.locator('[data-square="g8"] [data-piece="bK"]')).toBeVisible();
  await expect(page.getByTestId("puzzle-move-input")).toBeDisabled();
  await page.getByRole("button", { name: "Previous move" }).click();
  await expect(page.locator('[data-square="h5"] [data-piece="wN"]')).toBeVisible();
  await page.getByRole("button", { name: "Next move" }).click();
  await page.getByRole("button", { name: "Resume puzzle" }).click();
  await page.getByTestId("puzzle-move-input").fill("Qxh7#");
  await page.getByTestId("puzzle-move-input").press("Enter");
  await expect(page.getByTestId("puzzle-feedback")).toContainText("solved", { timeout: 10_000 });
});

test("FR-12 generate puzzles button on the analysis page", async ({ page }) => {
  await registerFresh(page);
  await page.getByTestId("upload-file").setInputFiles({
    name: "gen.pgn",
    mimeType: "application/x-chess-pgn",
    buffer: Buffer.from('[Event "Gen"]\n[Result "1-0"]\n\n1. e4 e5 1-0', "utf8"),
  });
  await page.getByTestId("upload-submit").click();
  await expect(page.getByTestId("upload-success")).toBeVisible();
  await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click();
  await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });
  await page.getByTestId("start-analysis").click();
  await expect(page.getByTestId("analysis-report")).toBeVisible({ timeout: 15_000 });

  await page.getByTestId("generate-puzzles").click();
  await expect(page.getByTestId("generate-puzzles-status")).toContainText("accepted", { timeout: 10_000 });
});

test("NFR-10 axe-core reports no critical or serious violations on puzzles", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
  expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
});

test("FR-13 puzzle ...0007 full line with drag-drop promotion", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  // Navigate to puzzle ...0007 by cycling through puzzles until we find it
  // Theme is "pin", difficulty "hard"
  let found = false;
  for (let i = 0; i < 20 && !found; i++) {
    const theme = page.getByTestId("puzzle-theme");
    await expect(theme).toBeVisible({ timeout: 5000 });
    const themeText = await theme.textContent();
    if (themeText?.includes("pin") && themeText?.includes("hard")) {
      found = true;
      break;
    }
    await page.getByTestId("puzzle-next").click();
  }
  expect(found).toBeTruthy();

  // Move 1: e6e7 (white pawn from e6 to e7) - drag from e6 to e7
  await page.getByTestId("puzzle-board").locator('[data-square="e6"] [data-piece="wP"]').dragTo(page.getByTestId("puzzle-board").locator('[data-square="e7"]'));
  await expect(page.getByTestId("puzzle-feedback")).toContainText("Engine replied h8g8", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-board").locator('[data-square="g8"] [data-piece="bK"]')).toBeVisible({ timeout: 5_000 });

  await page.getByTestId("puzzle-board").evaluate(board => board.scrollIntoView({ block: "center", behavior: "instant" }));
  const from = (await page.locator('[data-square="b2"]').boundingBox())!;
  const to = (await page.locator('[data-square="f6"]').boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 5 });
  const ghost = page.getByTestId("drag-piece");
  await expect(ghost.locator('[data-piece="wQ"]')).toBeVisible();
  await expect(ghost).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.mouse.up();
  await expect(page.getByTestId("puzzle-feedback")).toContainText("Engine replied f8f6", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-board").locator('[data-square="f6"] [data-piece="bR"]')).toBeVisible({ timeout: 5_000 });

  // Move 3: e7e8q (white pawn from e7 to e8 with promotion to queen) - drag from e7 to e8
  await page.getByTestId("puzzle-board").locator('[data-square="e7"] [data-piece="wP"]').dragTo(page.getByTestId("puzzle-board").locator('[data-square="e8"]'));
  await expect(page.getByRole("button", { name: /^Promote to/ })).toHaveCount(4);
  await page.getByRole("button", { name: "Promote to queen" }).click();
  await expect(page.getByTestId("puzzle-feedback")).toContainText("solved", { timeout: 10_000 });

  // Verify the solution is shown with SAN
  await expect(page.getByTestId("puzzle-solution")).toContainText("e8=Q");
  await page.getByRole("button", { name: "Analyze puzzle" }).click();
  for (const square of ["e6", "e7", "h8", "g8", "b2", "f6", "f8", "f6", "e7", "e8"]) {
    await page.locator('[data-square="' + square + '"]').click();
  }
  await page.getByRole("button", { name: "Promote to knight" }).click();
  await expect(page.locator('[data-square="e8"] [data-piece="wN"]')).toBeVisible();
});

test("FR-13 hint label shows 'Hint (1 used)' and button enabled after one hint", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  // Click hint once
  const [res1] = await Promise.all([
    page.waitForResponse((response) => response.url().includes("hint")),
    page.getByTestId("puzzle-hint").click(),
  ]);
  expect(res1.ok()).toBeTruthy();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Theme:");

  // Button should show "Hint (1 used)" and be enabled
  await expect(page.getByTestId("puzzle-hint")).toBeEnabled();
  await expect(page.getByTestId("puzzle-hint")).toContainText("Hint (1 used)", { timeout: 5000 });
});

test("FR-13 hints available again after correct first move on multi-move puzzle", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  // The first puzzle is back-rank mate (1 move), skip to multi-move
  await page.getByTestId("puzzle-next").click();
  
  const theme = page.getByTestId("puzzle-theme");
  await expect(theme).toContainText(/mate in n/i, { timeout: 10_000 });

  // Take theme hint
  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Theme:");

  // Take piece hint
  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Move the");

  // Take square hint
  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Play from");

  // Submit first move (Nf6+)
  await page.getByTestId("puzzle-move-input").fill("Nf6+");
  await page.getByTestId("puzzle-move-submit").click();
  await expect(page.getByTestId("puzzle-feedback")).toContainText("Engine replied", { timeout: 10_000 });

  // Now hints should be available again for the second move
  await expect(page.getByTestId("puzzle-hint")).toBeEnabled();
  await expect(page.getByTestId("puzzle-hint")).toContainText("Hint (");

  // Click hint - should get piece hint for second move
  const [res1] = await Promise.all([
    page.waitForResponse((response) => response.url().includes("hint")),
    page.getByTestId("puzzle-hint").click(),
  ]);
  expect(res1.ok()).toBeTruthy();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Move the queen", { timeout: 5000 });
});

test.describe("FR-13 touch board", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  test("tap to select, tap to cancel, then drag to mate", async ({ page }) => {
    await page.goto("/puzzles");
    const rook = page.locator('[data-square="a1"]');
    const target = page.locator('[data-square="a8"]');
    await rook.tap();
    await expect(target).toHaveAttribute("data-legal", "true");
    await rook.tap();
    await expect(target).not.toHaveAttribute("data-legal", "true");
    const from = (await rook.boundingBox())!;
    const to = (await target.boundingBox())!;
    const session = await page.context().newCDPSession(page);
    const center = (box: typeof from) => ({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [center(from)] });
    await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [center(to)] });
    await expect(page.getByTestId("drag-piece")).toBeVisible();
    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await expect(page.getByTestId("puzzle-feedback")).toContainText("solved");
  });
});
