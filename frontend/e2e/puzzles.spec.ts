import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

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
  const stamp = Date.now();
  await page.getByLabel("Email").fill(`puzzler-${stamp}@example.test`);
  await page.getByLabel("Password").fill("password123");
  await page.getByLabel("Display name").fill("Puzzler");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible();
}

async function openPuzzles(page: import("@playwright/test").Page) {
  await page.getByRole("link", { name: "Puzzles", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Puzzles", level: 1 })).toBeVisible();
  await expect(page.getByTestId("puzzle-objective")).toBeVisible({ timeout: 15_000 });
}

test("FR-13 wrong move gives feedback and records an incorrect attempt", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  await page.getByTestId("puzzle-move-input").fill("a1a7");
  await page.getByTestId("puzzle-move-submit").click();

  await expect(page.getByTestId("puzzle-feedback")).toContainText("Incorrect", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-attempt")).toBeVisible();
  await expect(page.getByTestId("puzzle-attempt")).toContainText("false");
  await expect(page.getByTestId("puzzle-attempt")).toContainText("a1a7");
  await expect(page.getByTestId("puzzle-solution")).toHaveCount(0);
});

test("FR-13 hint increments hints_used; solving shows the solution", async ({ page }) => {
  await registerFresh(page);
  await openPuzzles(page);

  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("Theme:");
  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toContainText("from-square");

  await page.getByTestId("puzzle-move-input").fill("a1a8");
  await page.getByTestId("puzzle-move-submit").click();

  await expect(page.getByTestId("puzzle-feedback")).toContainText("solved", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-hints-used")).toHaveText("2");
  await expect(page.getByTestId("puzzle-solution")).toContainText("a1a8");
});

test("FR-13 no response before completion contains the solution", async ({ page }) => {
  await registerFresh(page);

  const leaked: string[] = [];
  const leakMarkers = ["solver_moves", "engine_replies", "solution_json", '"moves":['];
  page.on("response", async (response) => {
    if (response.status() === 204) return;
    const contentType = response.headers()["content-type"] ?? "";
    if (!contentType.includes("application/json")) return;
    let text = "";
    try {
      text = await response.text();
    } catch {
      return;
    }
    if (leakMarkers.some((marker) => text.includes(marker))) {
      leaked.push(`${response.request().method()} ${response.url()}`);
    }
  });

  await openPuzzles(page);

  await page.getByTestId("puzzle-hint").click();
  await expect(page.getByTestId("puzzle-hint-text")).toBeVisible();

  await page.getByTestId("puzzle-move-input").fill("a1a7");
  await page.getByTestId("puzzle-move-submit").click();
  await expect(page.getByTestId("puzzle-feedback")).toContainText("Incorrect", { timeout: 10_000 });

  expect(leaked, JSON.stringify(leaked)).toEqual([]);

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

  // First puzzle is single-move mate; advance to the multi-move pin puzzle
  await page.getByTestId("puzzle-next").click();
  await expect(page.getByTestId("puzzle-theme")).toContainText("pin", { timeout: 10_000 });

  await page.getByTestId("puzzle-move-input").fill("Nf3");
  await page.getByTestId("puzzle-move-submit").click();
  await expect(page.getByTestId("puzzle-feedback")).toContainText("Engine replied", { timeout: 10_000 });
  await expect(page.getByTestId("puzzle-move-input")).toBeEnabled();

  await page.getByTestId("puzzle-move-input").fill("f1b5");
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
