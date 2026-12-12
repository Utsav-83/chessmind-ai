import { expect, test } from "@playwright/test";
test("FR-08 navigation visits every primary section", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  const logout = page.getByRole("button", { name: "Log out" });
  const signIn = page.getByRole("heading", { name: "Sign in" });
  await expect(logout.or(signIn)).toBeVisible();
  if (await signIn.isVisible().catch(() => false)) {
    await page.getByRole("link", { name: "Create one" }).click();
    await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
    const unique = `${Date.now()}-${test.info().workerIndex}-${Math.random().toString(36).slice(2, 8)}`;
    await page.getByLabel("Email").fill(`nav-${unique}@example.com`);
    await page.getByLabel("Password").fill("password123");
    await page.getByLabel("Display name").fill("Nav");
    await page.getByRole("button", { name: "Register" }).click();
    await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible();
  }
  if (process.env.NEXT_PUBLIC_MOCK_DOMAINS === "") await expect(page.getByText("MOCK DATA:")).toHaveCount(0);
  else await expect(page.getByText("MOCK DATA:")).toBeVisible();
  for (const [label, heading] of [["Games", "Games"], ["Puzzles", "Puzzles"], ["Learning", "Learning"], ["Dashboard", "Play. Learn. Improve."]] as const) {
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: label }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
    const current = page.getByRole("navigation").getByRole("link", { name: label });
    await expect(current).toHaveAttribute("aria-current", "page");
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    if (label === "Puzzles") {
      await expect(page.getByTestId("puzzle-board").locator("[data-square]")).toHaveCount(64);
    }
  }
  expect(errors).toEqual([]);
});
