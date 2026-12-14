import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const foolMatePgn = '[Event "Tutorial game"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1';
const failPgn = '[Event "Flaky engine"]\n[Analysis-Fail "true"]\n[Result "1-0"]\n\n1. e4 e5 1-0';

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
  await page.getByLabel("Email").fill(`analyst-${unique}@example.com`);
  await page.getByLabel("Password").fill("password123");
  await page.getByLabel("Display name").fill("Analyst");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible();
}

async function uploadAndOpen(page: import("@playwright/test").Page, contents: string, name: string) {
  await page.getByTestId("upload-file").setInputFiles({
    name,
    mimeType: "application/x-chess-pgn",
    buffer: Buffer.from(contents, "utf8"),
  });
  await page.getByTestId("upload-submit").click();
  await expect(page.getByTestId("upload-success")).toBeVisible();
  await page.getByTestId("upload-success").getByRole("link", { name: "Open replay" }).click();
  await expect(page.getByRole("heading", { name: /vs/ })).toBeVisible({ timeout: 15_000 });
}

test("FR-04/FR-08 start analysis, see progress, open report, click blunder graph point", async ({ page }) => {
  await registerFresh(page);
  await uploadAndOpen(page, foolMatePgn, "fool.pgn");

  await page.getByTestId("start-analysis").click();
  await expect(page.getByTestId("analysis-progress")).toBeVisible();
  await expect(page.getByTestId("analysis-report")).toBeVisible({ timeout: 15_000 });

  const blunderPoint = page.getByTestId("graph-point-3");
  await expect(blunderPoint).toBeVisible();
  await blunderPoint.click();
  await expect(page.locator('button[data-ply="3"]')).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("evidence-ply")).toHaveText("3");
  await expect(page.getByTestId("engine-evidence").getByTestId("label-blunder")).toBeVisible();
});

test("FR-04 failure then retry recovers the report", async ({ page }) => {
  await registerFresh(page);
  await uploadAndOpen(page, failPgn, "fail.pgn");
  await page.context().setOffline(true);
  try{
    await page.getByTestId("start-analysis").click();
    await expect(page.getByTestId("analysis-failure")).toContainText("Analysis could not be started",{timeout:15000});
  }finally{
    await page.context().setOffline(false);
  }

  await page.getByTestId("retry-analysis").click();
  await expect(page.getByTestId("analysis-report")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("analysis-failure")).toHaveCount(0);
});

test("NFR-10 axe-core reports no critical or serious violations with the report open", async ({ page }) => {
  await registerFresh(page);
  await uploadAndOpen(page, foolMatePgn, "axe-analysis.pgn");
  await page.getByTestId("start-analysis").click();
  await expect(page.getByTestId("analysis-report")).toBeVisible({ timeout: 15_000 });

  const results = await new AxeBuilder({ page }).analyze();
  const blocking = results.violations.filter((violation) => violation.impact === "critical" || violation.impact === "serious");
  expect(blocking, JSON.stringify(blocking, null, 2)).toEqual([]);
});
