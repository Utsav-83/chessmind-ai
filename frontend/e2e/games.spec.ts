import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const matingPgn = "1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# 1-0";
const illegalPgn = "1. e4 e5 2. Ke3";
const twoGamePgn = "[Event \"A\"]\n1. e4 1-0\n\n[Event \"B\"]\n1. d4 0-1";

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
  await page.getByLabel("Email").fill(`player-${unique}@example.com`);
  await page.getByLabel("Password").fill("password123");
  await page.getByLabel("Display name").fill("Tester");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible();
}

async function uploadPgn(page: import("@playwright/test").Page, contents: string, name = "game.pgn") {
  await page.getByTestId("upload-file").setInputFiles({
    name,
    mimeType: "application/x-chess-pgn",
    buffer: Buffer.from(contents, "utf8"),
  });
  await page.getByTestId("upload-submit").click();
}

test("FR-01/FR-02/FR-03 register, upload, and step through all plies with FEN from the API", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await registerFresh(page);
  await uploadPgn(page, matingPgn, "mate.pgn");
  await expect(page.getByTestId("upload-success")).toBeVisible();

  await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click();
  await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });

  const gameId = new URL(page.url()).pathname.split("/").pop()!;
  const apiGame = await page.evaluate(async (gameIdArg) => {
    const response = await fetch(`http://127.0.0.1:8000/api/v1/games/${gameIdArg}`, { credentials: "include" });
    if (!response.ok) throw new Error(`status ${response.status}`);
    return response.json() as Promise<{ moves: { ply: number; fen_after: string }[] }>;
  }, gameId);
  expect(apiGame.moves).toHaveLength(7);

  for (let target = 1; target <= 7; target += 1) {
    await page.locator(`[data-ply="${target}"]`).click();
    await expect(page.locator(`[data-ply="${target}"]`)).toHaveAttribute("aria-current", "true");
  }

  const boardFen = await page.getByTestId("board-fen").getAttribute("data-fen");
  expect(boardFen).toBe(apiGame.moves[6].fen_after);
  expect(errors).toEqual([]);
});

test("FR-02 illegal move names the ply and two-game file returns MULTIPLE_GAMES", async ({ page }) => {
  await registerFresh(page);

  await uploadPgn(page, illegalPgn, "illegal.pgn");
  await expect(page.getByTestId("upload-error")).toContainText("ply 3");

  await uploadPgn(page, twoGamePgn, "two-games.pgn");
  await expect(page.getByTestId("upload-error")).toContainText("MULTIPLE_GAMES");
});

test("NFR-10 keyboard-only navigation steps plies", async ({ page }) => {
  await registerFresh(page);
  await uploadPgn(page, matingPgn, "keyboard.pgn");
  await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click();
  await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });

  const controls = page.getByTestId("replay-controls");
  await controls.focus();
  await expect(controls).toBeFocused();

  await page.keyboard.press("Home");
  const startFen = await page.getByTestId("board-fen").getAttribute("data-fen");
  expect(startFen).toBeTruthy();
  await expect(page.locator('[data-ply="7"]')).not.toHaveAttribute("aria-current", "true");

  await page.keyboard.press("ArrowRight");
  const afterOne = await page.getByTestId("board-fen").getAttribute("data-fen");
  expect(afterOne).not.toBe(startFen);

  await page.keyboard.press("End");
  const endFen = await page.getByTestId("board-fen").getAttribute("data-fen");
  expect(endFen).toBeTruthy();
  await expect(page.locator('[data-ply="7"]')).toHaveAttribute("aria-current", "true");

  await page.keyboard.press("Home");
  await expect(page.locator('[data-ply="1"]')).not.toHaveAttribute("aria-current", "true");
});

test("NFR-10 axe-core reports no critical or serious violations on replay", async ({ page }) => {
  await registerFresh(page);
  await uploadPgn(page, matingPgn, "axe.pgn");
  await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click();
  await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });

  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
  expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
});

test("FR-03 demo library opens playable games from both sites", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_MOCK_DOMAINS === "", "Demo library is local to mock mode");
  await page.goto("/games");
  const games = page.locator(".game-list li");
  await expect(games.filter({ hasText: "Lichess" })).toHaveCount(6);
  await expect(games.filter({ hasText: "Chess.com" })).toHaveCount(6);
  await expect(games.first()).toContainText(/\d+ moves/);
  const title = "Utsav_8391 (1471) vs Zh0000pa (1467)";
  await expect(page.getByRole("link", { name: "MR_D3VIL (1777) vs Tarunverma5 (1500)" })).toBeVisible();
  await expect(page.getByRole("link", { name: "sarthakjain73 (1394) vs Utsav_8391 (1431)" })).toBeVisible();
  await page.getByRole("link", { name: title }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.locator("[data-square]")).toHaveCount(64);
});
