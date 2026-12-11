import { expect, type Page } from "@playwright/test";

/** MOCK demo staff (packages/db/seed: one account per role, shared demo password). */
export const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || "Demo-Narayana-2026";
export const ROLES = {
  super: "demo.superadmin",
  editor: "demo.contenteditor",
  desk: "demo.reception",
  viewer: "demo.viewer",
} as const;
export type RoleName = keyof typeof ROLES;
export const stateFile = (r: RoleName) => `e2e/.auth/${r}.json`;

/**
 * Signs in through the real login screen: password step, then the 6-digit code step (the demo code
 * the screen shows in development). Waits out the API's sign-in rate limit if it is hit.
 */
export async function signIn(page: Page, username: string, password = DEMO_PASSWORD) {
  for (let attempt = 0; attempt < 3; attempt++) {
    await page.goto("/admin/login");
    await page.getByLabel("Email or username").fill(username);
    await page.getByLabel("Password").fill(password);
    await page.getByTestId("login-submit").click();
    const outcome = await Promise.race([
      page.getByTestId("demo-code").waitFor().then(() => "code" as const),
      page.getByTestId("login-error").waitFor().then(() => "error" as const),
    ]);
    if (outcome === "error") {
      const msg = (await page.getByTestId("login-error").textContent()) ?? "";
      if (/too many tries from this device/i.test(msg)) {
        await page.waitForTimeout(61_000);
        continue;
      }
      throw new Error(`sign-in failed for ${username}: ${msg}`);
    }
    const code = ((await page.getByTestId("demo-code").locator("strong").textContent()) ?? "").trim();
    expect(code).toMatch(/^\d{6}$/);
    await page.getByLabel("6-digit code").fill(code);
    await page.getByTestId("login-submit").click();
    const result = await Promise.race([
      page.waitForURL((u) => !u.pathname.endsWith("/login")).then(() => "ok" as const),
      page.getByTestId("login-error").waitFor().then(() => "error" as const),
    ]);
    if (result === "ok") return;
    const msg = (await page.getByTestId("login-error").textContent()) ?? "";
    if (/too many tries from this device/i.test(msg)) {
      await page.waitForTimeout(61_000);
      continue;
    }
    throw new Error(`code step failed for ${username}: ${msg}`);
  }
  throw new Error(`sign-in kept hitting the rate limit for ${username}`);
}

/**
 * Opens an admin page and waits for the signed-in shell (the session check can be slow on a loaded
 * dev machine). Saved sessions are shared by many tests: they work only while the access cookie is
 * fresh (15 minutes), because a refresh token can be used once (reuse ends the session on purpose).
 */
export async function openAdmin(page: Page, path = "/admin") {
  await page.goto(path);
  await expect(page.getByTestId("topbar")).toBeVisible({ timeout: 60_000 });
}

/** No horizontal scroll at the current width. */
export async function noOverflow(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
}
