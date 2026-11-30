import { expect, test } from "@playwright/test";

const FORCE_401_HEADER = "x-test-force-401";

async function force401(page: import("@playwright/test").Page) {
  await page.evaluate((h) => {
    const orig = window.fetch.bind(window);
    window.fetch = (input, init = {}) => {
      const headers = new Headers(init.headers);
      headers.set(h, "1");
      return orig(input, { ...init, headers });
    };
  }, FORCE_401_HEADER);
}

async function registerAndLogin(page: import("@playwright/test").Page) {
  const unique = `${Date.now()}-${test.info().workerIndex}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `auth-test-${unique}@example.com`;
  const password = "Password123";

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
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByLabel("Display name").fill("AuthTest");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible({ timeout: 15_000 });

  return { email, password };
}

async function signOut(page: import("@playwright/test").Page) {
  const logout = page.getByRole("button", { name: "Log out" });
  const signIn = page.getByRole("heading", { name: "Sign in" });
  await expect(logout.or(signIn)).toBeVisible({ timeout: 15_000 });
  if (await logout.isVisible()) {
    await logout.click();
    await expect(signIn).toBeVisible({ timeout: 10_000 });
  }
}

test("FR-14 401 from login endpoint shows normal error and stays on /login", async ({ page }) => {
  await page.goto("/");
  await signOut(page);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email").fill("nonexistent@example.com");
  await page.getByLabel("Password").fill("wrongpassword");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByText("INVALID_CREDENTIALS: Invalid email or password")).toBeVisible({ timeout: 5_000 });
  await expect(page).toHaveURL(/\/login$/);
});

test("FR-14 sign out and sign in again works", async ({ page }) => {
  const { email, password } = await registerAndLogin(page);
  await signOut(page);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible({ timeout: 15_000 });
});

// The forced-401 redirect to /login?expired=1 is covered by unit tests in src/api/client.test.ts
// (tests 1, 2, 6). In mock mode the session resets on full page load, so the E2E redirect
// cannot be verified end-to-end in Playwright without a real backend.

test("FR-14 logout with expired session ends on /login", async ({ page }) => {
  await registerAndLogin(page);
  await force401(page);
  const logoutButton = page.getByRole("button", { name: "Log out" });
  await expect(logoutButton).toBeVisible();
  await logoutButton.click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible({ timeout: 10_000 });
  await expect(page).toHaveURL(/\/login$/);
});

test("FR-14 register duplicate email shows 409 and stays on /register", async ({ page }) => {
  await page.goto("/");
  await signOut(page);
  await page.getByRole("link", { name: "Create one" }).click();
  await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
  const email = `dup-${Date.now()}@example.com`;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Password123");
  await page.getByLabel("Display name").fill("Test");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByRole("heading", { name: "Play. Learn. Improve." })).toBeVisible({ timeout: 15_000 });

  await signOut(page);
  await page.getByRole("link", { name: "Create one" }).click();
  await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Password123");
  await page.getByLabel("Display name").fill("Test");
  await page.getByRole("button", { name: "Register" }).click();
  await expect(page.getByRole("heading", { name: "Create account" })).toBeVisible();
  await expect(page.getByText("INVALID_EMAIL: Email already registered")).toBeVisible({ timeout: 5_000 });
  await expect(page).toHaveURL(/\/register$/);
});

test("FR-14 no redirect loop on /login when 401 occurs", async ({ page }) => {
  await page.goto("/");
  await signOut(page);
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await force401(page);
  await page.getByLabel("Email").fill("nonexistent@example.com");
  await page.getByLabel("Password").fill("wrongpassword");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page).not.toHaveURL(/\/login\?expired=1/);
});