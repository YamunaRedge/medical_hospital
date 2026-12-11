import { mkdirSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { quietPopup } from "./helpers";

/**
 * Home page "Meet our experienced Doctors": the Heads of Department carousel (2026-11-12 request).
 * Screenshots go to docs/screens/hod-carousel/.
 */
const OUT = new URL("../../../docs/screens/hod-carousel/", import.meta.url);
mkdirSync(OUT, { recursive: true });
const file = (name: string) => new URL(`${name}.png`, OUT).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const index = (page: Page) => page.getByTestId("hod-carousel").getAttribute("data-index");
const active = (page: Page) => page.locator("[data-testid=hod-slide][data-active=true]");

test.beforeEach(async ({ context }) => quietPopup(context));

for (const width of [1440, 390]) {
  for (const locale of ["te", "en"]) {
    test(`layout and screenshot at ${width}px (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto(`/${locale}`);
      const c = page.getByTestId("hod-carousel");
      await c.scrollIntoViewIfNeeded();
      await expect(page.getByTestId("hod-slide")).toHaveCount(5);
      await expect(page.locator("[data-list=doctor-rows]")).toHaveCount(0); // the old list is gone
      const banner = active(page).getByTestId("hod-banner");
      const btn = active(page).getByTestId("hod-book");
      const [b, k] = [(await banner.boundingBox())!, (await btn.boundingBox())!];
      expect(k.height).toBeGreaterThanOrEqual(44);
      // Button in the bottom-right corner of the banner.
      expect(b.x + b.width - (k.x + k.width)).toBeLessThanOrEqual(40);
      expect(b.y + b.height - (k.y + k.height)).toBeLessThanOrEqual(40);
      if (width === 390) {
        expect(b.width).toBeGreaterThanOrEqual(390 - 2 * 16 - 1); // fills the width inside the gutters
        const photo = (await active(page).locator("[data-testid=hod-banner] img").first().boundingBox())!;
        const name = (await active(page).locator("a[href*='/doctors/']").boundingBox())!;
        expect(name.y).toBeGreaterThan(photo.y + photo.height - 1); // photo on top, text below
        // The floating help button never covers the carousel controls, wherever they are on screen.
        const controls = page.getByTestId("hod-controls");
        for (const align of ["end", "center"] as const) {
          await controls.evaluate((el, a) => el.scrollIntoView({ block: a }), align);
          // The row spans the width; measure from the first to the last button actually drawn.
          const [first, last] = [(await controls.locator(":scope > *").first().boundingBox())!, (await controls.locator(":scope > *").last().boundingBox())!];
          const c = { x: first.x, width: last.x + last.width - first.x };
          const f = (await page.getByTestId("help-fab").boundingBox())!;
          const overlapX = Math.min(c.x + c.width, f.x + f.width) - Math.max(c.x, f.x);
          expect(overlapX, `controls end at ${c.x + c.width}, help button starts at ${f.x}`).toBeLessThanOrEqual(0);
        }
        await c.scrollIntoViewIfNeeded();
      }
      await page.mouse.move(0, 0);
      await page.screenshot({ path: file(`hod-${locale}-${width}`), clip: { x: 0, y: Math.max(0, (await page.locator("#h-doctors").boundingBox())!.y - 24), width, height: Math.min(width === 390 ? 1100 : 760, 4000) } });
    });
  }
}

test("auto-advances every 5 s, pauses on hover and with the pause button, loops", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/en");
  await page.getByTestId("hod-carousel").scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  expect(await index(page)).toBe("0");
  await expect.poll(() => index(page), { timeout: 7_000 }).toBe("1"); // auto-advanced
  // Hover: stays put for longer than one interval.
  await page.getByTestId("hod-carousel").hover();
  const held = await index(page);
  await page.waitForTimeout(6_500);
  expect(await index(page)).toBe(held);
  // Leave: it moves again.
  await page.mouse.move(0, 0);
  await expect.poll(() => index(page), { timeout: 7_000 }).not.toBe(held);
  // Loop: next from the last goes to the first; prev from the first goes to the last.
  await page.getByTestId("hod-dot").nth(4).click();
  await page.getByTestId("hod-next").click();
  expect(await index(page)).toBe("0");
  await page.getByTestId("hod-prev").click();
  expect(await index(page)).toBe("4");
  // Pause button stops auto-advance.
  await page.getByTestId("hod-pause").click();
  await page.mouse.move(0, 0);
  await page.locator("body").click({ position: { x: 5, y: 5 } }); // move focus out of the carousel
  const stopped = await index(page);
  await page.waitForTimeout(6_500);
  expect(await index(page)).toBe(stopped);
});

test("swipes on a phone and pauses while touched", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await quietPopup(context);
  const page = await context.newPage();
  await page.goto("/en");
  const c = page.getByTestId("hod-carousel");
  await c.scrollIntoViewIfNeeded();
  const swipe = (dx: number) =>
    c.evaluate((el, d) => {
      const box = el.getBoundingClientRect();
      const y = box.top + 120;
      const x0 = box.left + box.width / 2;
      const t = (x: number) => new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
      el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t(x0)], changedTouches: [t(x0)] }));
      el.dispatchEvent(new TouchEvent("touchend", { bubbles: true, touches: [], changedTouches: [t(x0 + d)] }));
    }, dx);
  await page.getByTestId("hod-dot").nth(0).click();
  await swipe(-120); // swipe left: next
  expect(await index(page)).toBe("1");
  await swipe(120); // swipe right: previous
  expect(await index(page)).toBe("0");
  // While a finger is down, it does not advance.
  await c.evaluate((el) => {
    const t = new Touch({ identifier: 2, target: el, clientX: 100, clientY: 300 });
    el.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, touches: [t], changedTouches: [t] }));
  });
  await expect(c).toHaveAttribute("data-paused", "true");
  await page.waitForTimeout(6_000);
  expect(await index(page)).toBe("0");
  await context.close();
});

test("reduced motion: no auto-scroll, arrows still work", async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });
  await quietPopup(context);
  const page = await context.newPage();
  await page.goto("/en");
  await page.getByTestId("hod-carousel").scrollIntoViewIfNeeded();
  await page.mouse.move(0, 0);
  await page.waitForTimeout(6_500);
  expect(await index(page)).toBe("0");
  await expect(page.getByTestId("hod-pause")).toHaveCount(0);
  await page.getByTestId("hod-next").click();
  expect(await index(page)).toBe("1");
  await context.close();
});

test("each banner's Book Appointment pre-selects that doctor and department", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/en");
  await page.getByTestId("hod-carousel").scrollIntoViewIfNeeded();
  for (let k = 0; k < 5; k++) {
    await page.getByTestId("hod-dot").nth(k).click();
    const banner = active(page).getByTestId("hod-banner");
    const [doctor, department] = [await banner.getAttribute("data-doctor"), await banner.getAttribute("data-department")];
    await active(page).getByTestId("hod-book").click();
    const dialog = page.getByTestId("booking-dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.locator("#bk-dept")).toHaveValue(department!);
    await expect(dialog.locator("#bk-doc")).toHaveValue(doctor!, { timeout: 15_000 });
    if (k === 0) await page.screenshot({ path: file("hod-book-preselected") });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
});

test('"Find Doctors" opens the doctors search page', async ({ page }) => {
  await page.goto("/en");
  const link = page.getByRole("link", { name: "Find Doctors", exact: true });
  await expect(link).toHaveAttribute("href", "/en/doctors");
  await link.click();
  await expect(page).toHaveURL(/\/en\/doctors$/);
  await page.goto("/te");
  await expect(page.getByRole("link", { name: "డాక్టర్లను వెతకండి" })).toHaveAttribute("href", "/te/doctors");
});
