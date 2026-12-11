import { defineConfig, devices } from "@playwright/test";

/**
 * E2E against a production build (next build && next start on :3090) and the real API (:4000).
 * The Docker-free Express API must be running with pnpm dev:local:api.
 */
const PORT = Number(process.env.E2E_PORT ?? 3090);
export default defineConfig({
  testDir: "./e2e",
  // Visual baselines are committed for Windows (where the site is developed); CI on Linux skips them
  // until Linux baselines are recorded (fonts render differently per OS).
  testIgnore: process.env.CI ? ["**/visual.spec.ts"] : [],
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "e2e-results.json" }]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", screenshot: "only-on-failure", ...devices["Desktop Chrome"] },
  webServer: process.env.E2E_NO_SERVER
    ? undefined
    : { command: `pnpm exec next start -p ${PORT}`, url: `http://localhost:${PORT}/te`, reuseExistingServer: true, timeout: 120_000 },
});
