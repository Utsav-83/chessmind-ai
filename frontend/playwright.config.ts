import { defineConfig, devices } from "@playwright/test";

const FRONTEND_PORT = parseInt(process.env.FRONTEND_PORT || "3000", 10);
const MOCK_DOMAINS = "auth,games,analysis,explanations,coach,puzzles,learning,historical";
const IS_REAL_MODE = process.env.NEXT_PUBLIC_MOCK_DOMAINS === "";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  workers: 2,
  use: { baseURL: `http://127.0.0.1:${FRONTEND_PORT}`, trace: "retain-on-failure", ...devices["Desktop Chrome"] },
  webServer: {
    command: "npm run dev",
    url: `http://127.0.0.1:${FRONTEND_PORT}`,
    env: { PORT: String(FRONTEND_PORT), NEXT_PUBLIC_MOCK_DOMAINS: MOCK_DOMAINS },
    // In real mode, fail fast if a foreign server is already on the port.
    // In mock mode, reuse if not in CI (original behavior).
    reuseExistingServer: IS_REAL_MODE ? false : !process.env.CI,
    timeout: 120_000,
  },
});
