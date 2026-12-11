import { expect, test } from "@playwright/test";
import { quietPopup } from "./helpers";

/**
 * Visual regression baselines (PLAN M5) for the key pages: the first screen at 390 and 1440 px,
 * Telugu and English. Live values (OPD status, doctors in today) are marked data-dynamic and masked.
 * Baselines live in e2e/visual.spec.ts-snapshots/ and are per platform (Playwright adds the OS to
 * the name). Update after an intended design change: pnpm exec playwright test visual --update-snapshots
 * CI (Linux) has no committed Linux baselines yet, so CI skips this file (see playwright.config.ts).
 */
const PAGES = [
  ["home", ""],
  ["doctor", "/doctors/dr-s-venkata-rao"],
  ["department", "/departments/cardiology"],
  ["book", "/book"],
  ["about", "/about"],
  ["contact", "/contact"],
  ["book-test", "/book-test"],
] as const;

test.beforeEach(async ({ context }) => quietPopup(context));

for (const [w, h] of [[390, 844], [1440, 900]] as const) {
  for (const locale of ["te", "en"] as const) {
    for (const [name, path] of PAGES) {
      test(`visual: ${name} ${locale} ${w}`, async ({ page }) => {
        await page.setViewportSize({ width: w, height: h });
        await page.goto(`/${locale}${path}`, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        await page.waitForLoadState("networkidle").catch(() => undefined);
        await expect(page).toHaveScreenshot(`${name}-${locale}-${w}.png`, {
          mask: [page.locator("[data-dynamic]")],
          maxDiffPixelRatio: 0.01,
          animations: "disabled",
          caret: "hide",
        });
      });
    }
  }
}
