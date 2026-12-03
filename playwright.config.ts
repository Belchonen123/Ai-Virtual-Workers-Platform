import { defineConfig, devices } from "@playwright/test";

/**
 * CRM / dashboard UI tests. Requires Next + Convex reachable (e.g. `npm run dev` and Convex dev, or `dev:with-convex`).
 *
 * - Default: `reuseExistingServer` so a dev server you already started is used.
 * - Set `PLAYWRIGHT_START_SERVER=1` to have Playwright run `npm run dev` if missing (Convex must still be running separately for real data).
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
    ...devices["Desktop Chrome"],
  },
  webServer:
    process.env.PLAYWRIGHT_START_SERVER === "1"
      ? {
          command: "npm run dev",
          url: "http://localhost:3000",
          reuseExistingServer: true,
          timeout: 120_000,
        }
      : undefined,
});
