import { defineConfig, devices } from "@playwright/test";

/**
 * E2E against a production build of the admin (next start on :3110, its own port, which the API's
 * CORS_ORIGINS already allows; the API refuses cross-site requests from other origins), served under /admin, and the
 * real API (:4000). The API, its worker and the Docker services must be running, with the MOCK seed
 * and the demo staff accounts (pnpm db:seed:staff).
 * "setup" signs each role in once through the real login screen (the API allows 10 sign-in requests
 * a minute per address) and saves the session for the other specs.
 */
const PORT = Number(process.env.E2E_PORT ?? 3110);
export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 2,
  retries: 0,
  reporter: [["list"], ["json", { outputFile: "e2e-results.json" }]],
  use: { baseURL: `http://localhost:${PORT}`, trace: "retain-on-failure", screenshot: "only-on-failure", ...devices["Desktop Chrome"] },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "admin", testIgnore: /auth\.setup\.ts/, dependencies: ["setup"] },
  ],
  webServer: process.env.E2E_NO_SERVER ? undefined : { command: `pnpm exec next start -p ${PORT}`, url: `http://localhost:${PORT}/admin/login`, reuseExistingServer: true, timeout: 120_000 },
});
