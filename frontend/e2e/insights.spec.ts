import { expect, test } from "@playwright/test";

test("FR-14/FR-15 Player Insights filters PGNs and coaches a real position", async ({ page }) => {
  test.skip(process.env.NEXT_PUBLIC_MOCK_DOMAINS === "", "Uses the selected demo PGNs");
  await page.goto("/");
  await page.getByRole("navigation", {name: "Main navigation"}).getByRole("link", {name: "Player Insights"}).click({ timeout: 10000 });
  await expect(page.getByRole("heading", { name: "Player Insights" })).toBeVisible();
  await expect(page.getByText("9 wins · 3 losses")).toBeVisible();
  await page.getByRole("button", {name:"Try the position"}).click();
  await page.locator('[data-square="f4"]').click();
  await page.locator('[data-square="h4"]').click();
  await expect(page.getByText(/Correct.*Rh4/)).toBeVisible();
  await page.getByLabel("Platform", {exact:true}).selectOption("Lichess");
  await expect(page.getByText("5 wins · 1 loss", {exact:true})).toBeVisible();
  await page.getByRole("button", {name:"Find player"}).click();
  await expect(page.getByRole("button", {name:"Search live"})).toBeVisible();
  await page.getByLabel("Username").fill("bad/user");
  await page.getByRole("button", {name:"Search live"}).click();
  await expect(page.getByRole("alert").filter({hasText:"Use 2"})).toContainText("letters");
  await page.getByLabel("Username").fill("Utsav_8391");
  await page.getByLabel("Player platform").selectOption("chess_com");
  await page.getByRole("button", {name:"View selected games"}).click();
  await expect(page.getByText("4 wins · 2 losses")).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  for (const name of ["Ratings","Openings","Weaknesses","Activity","Opponents","Training","Coach report","Overview"]) {
    await page.getByRole("button", {name,exact:true}).click();
    await expect(page.getByRole("button",{name,exact:true})).toHaveAttribute("aria-pressed","true");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  }
});
