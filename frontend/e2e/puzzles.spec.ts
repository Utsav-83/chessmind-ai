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

  // Hint 3: from and to square
  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Play from");
  await expect(page.getByTestId("puzzle-hint-text")).toContainText(" to ");

  // After 3 hints, button should be disabled and show "No more hints for this move"
  await expect(page.getByTestId("puzzle-hint")).toBeDisabled();
  await expect(page.getByTestId("puzzle-hint")).toContainText("No more hints for this move");

  await page.getByTestId("puzzle-move-input").fill("a1a8");
  await page.getByTestId("puzzle-move-submit").click();

  await expect(page.getByTestId("puzzle-feedback")).toContainText("solved", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-hints-used")).toHaveText("3");
  await expect(page.getByTestId("puzzle-solution")).toContainText("a1a8");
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
