import { expect, test } from "@playwright/test";
test("FR-08 navigation visits every primary section", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  if (process.env.NEXT_PUBLIC_MOCK_DOMAINS === "") await expect(page.getByText("MOCK DATA:")).toHaveCount(0);
  else await expect(page.getByText("MOCK DATA:")).toBeVisible();
  for (const [label, heading] of [["Games", "Games"], ["Puzzles", "Puzzles"], ["Learning", "Learning"], ["Dashboard", "Play. Learn. Improve."]] as const) {
    await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: label }).click();
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  }
  expect(errors).toEqual([]);
});
