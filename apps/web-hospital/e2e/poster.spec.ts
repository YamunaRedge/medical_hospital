import { expect, test, type Page } from "@playwright/test";
import { POSTER_POPUP } from "../src/config/poster-popup";
import { quietPopup } from "./helpers";

/**
 * Poster pop-up (2026-11-14), checked with the REAL interval from the config file (180 s): the page's
 * clock is installed by Playwright and fast-forwarded, so no build with a short interval is needed.
 * Screenshots go to docs/screens/poster/.
 */
const SHOTS = "../../docs/screens/poster";
const MS = POSTER_POPUP.intervalSec * 1000;

test.beforeEach(async ({ context, page }) => {
  await quietPopup(context); // keep the booking pop-up out of the way
  await page.clock.install();
});

const poster = (page: Page) => page.getByTestId("poster");
/** Lets `ms` of (visible-tab) time pass, then waits for the poster and returns its id. */
async function nextPoster(page: Page, ms = MS + 1500): Promise<string> {
  await page.clock.runFor(ms);
  await expect(poster(page)).toBeVisible({ timeout: 15_000 });
  return (await poster(page).getAttribute("data-poster"))!;
}
async function ready(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByTestId("site-header")).toBeVisible();
  await page.clock.runFor(500); // hydration timers
}

test(`not on load; every ${POSTER_POPUP.intervalSec} s, rotating, never the same twice in a row; Esc and X close it`, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await ready(page, "/en/doctors");
  await page.clock.runFor(MS - 3000);
  await page.waitForTimeout(1500);
  await expect(poster(page)).toHaveCount(0); // nothing before the interval
  const seen: string[] = [];
  for (let i = 0; i < 4; i++) {
    seen.push(await nextPoster(page, i === 0 ? 4500 : MS + 1500));
    if (i === 0) {
      for (let k = 0; k < 5; k++) {
        await page.keyboard.press("Tab");
        expect(await page.evaluate(() => !!document.activeElement?.closest("[data-testid=poster]")), "focus stays inside").toBe(true);
      }
      const x = (await page.getByTestId("poster-close").boundingBox())!;
      expect(Math.min(x.width, x.height)).toBeGreaterThanOrEqual(44);
      const blur = await page.locator("[data-slot=dialog-overlay]").evaluate((el) => getComputedStyle(el).backdropFilter);
      expect(blur, "blurred backdrop").toContain("blur");
      expect((await page.getByTestId("poster-image").boundingBox())!.height, "poster-sized photo").toBeGreaterThanOrEqual(200);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${SHOTS}/poster-desktop-1440.png` });
    }
    if (i % 2 === 0) await page.keyboard.press("Escape");
    else await page.getByTestId("poster-close").click();
    await expect(poster(page)).toHaveCount(0);
  }
  for (let i = 1; i < seen.length; i++) expect(seen[i], `poster ${i} differs from the one before`).not.toBe(seen[i - 1]);
  expect(new Set(seen).size).toBe(4);
});

test("a backdrop click closes it, and focus returns to where it was", async ({ page }) => {
  await ready(page, "/en/doctors");
  await page.locator("main a").first().focus();
  await nextPoster(page);
  await page.mouse.click(5, 5); // outside the poster
  await expect(poster(page)).toHaveCount(0);
  await page.clock.runFor(100); // the focus is given back right after the click
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("A");
});

for (const path of ["/en/book", "/en/book-test", "/en/reports", "/en/pay-bill", "/en/emergency"]) {
  test(`never on ${path}`, async ({ page }) => {
    await ready(page, path);
    await page.clock.runFor(MS * 2 + 2000);
    await page.waitForTimeout(1500);
    await expect(poster(page)).toHaveCount(0);
  });
}

test("waits while the tab is hidden", async ({ page }) => {
  await ready(page, "/en/doctors");
  const setVisible = (v: boolean) =>
    page.evaluate((vis) => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (vis ? "visible" : "hidden") });
      document.dispatchEvent(new Event("visibilitychange"));
    }, v);
  await setVisible(false);
  await page.clock.runFor(MS * 2);
  await page.waitForTimeout(1500);
  await expect(poster(page)).toHaveCount(0);
  await setVisible(true);
  await nextPoster(page);
});

test("waits while another dialog is open (the booking dialog)", async ({ page }) => {
  await ready(page, "/en/doctors");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("nmh:book", { detail: {} }))); // the header Book button was removed (2026-11-14)
  await expect(page.getByTestId("booking-dialog")).toBeVisible();
  await page.clock.runFor(MS + 3000);
  await page.waitForTimeout(1500);
  await expect(poster(page)).toHaveCount(0);
});

test("each button opens its flow", async ({ page }) => {
  await ready(page, "/en/doctors");
  const done = new Set<string>();
  for (let i = 0; i < 6 && done.size < 2; i++) {
    await nextPoster(page);
    const cta = (await page.getByTestId("poster-cta").getAttribute("data-cta"))!;
    const kind = cta.split(":")[0]!;
    if (done.has(kind)) {
      await page.keyboard.press("Escape");
      continue;
    }
    await page.getByTestId("poster-cta").click();
    if (kind === "book_test") {
      await expect(page).toHaveURL(/\/en\/book-test$/);
      await ready(page, "/en/doctors");
    } else {
      const dlg = page.getByTestId("booking-dialog");
      await expect(dlg).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(dlg).toHaveCount(0);
    }
    done.add(kind);
  }
  expect([...done].sort()).toEqual(["book_appointment", "book_test"]);
});

test("phone: within 90% width and 80% height, button visible without scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page, "/te/doctors");
  await nextPoster(page);
  const box = (await poster(page).boundingBox())!;
  expect(box.width).toBeLessThanOrEqual(390 * 0.9 + 0.5);
  expect(box.height).toBeLessThanOrEqual(844 * 0.8 + 0.5);
  await expect(page.getByTestId("poster-cta")).toBeInViewport({ ratio: 1 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${SHOTS}/poster-mobile-390-te.png` });
  // A short phone (landscape-like height): the photo shrinks, the button still fits.
  await page.setViewportSize({ width: 390, height: 520 });
  await expect(page.getByTestId("poster-cta")).toBeInViewport({ ratio: 1 });
});
