import { defineConfig, devices } from "@playwright/test";
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  // Playwright's default (cores/2) contends with the Next dev server's
  // on-demand compiles on this machine, pushing first-load assertions past
  // their timeouts (same constraint e2e-real.ps1 documents). Assertions
  // themselves are unchanged.
  workers: 2,
  use: { baseURL: "http://127.0.0.1:3000", trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: { command: "npm run dev", url: "http://127.0.0.1:3000", reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
