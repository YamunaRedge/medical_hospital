import { expect, test, type Locator, type Page } from "@playwright/test";
import { quietPopup } from "./helpers";

test.beforeEach(async ({ context }) => quietPopup(context));

/** Live strip, insurance & schemes, mobile department day list, emergency banner. */
const WIDTHS = [1440, 768, 390] as const;
const SHOTS = "../../docs/screens/home-redesign";
const DEPT = "/te/departments/cardiology";

async function noSideScroll(page: Page) {
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over, "horizontal page scroll").toBeLessThanOrEqual(0);
}

/** Symmetric padding, and the icon+label block centred in the button both ways (±1px). */
async function centred(btn: Locator) {
  const m = await btn.evaluate((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const c = range.getBoundingClientRect();
    return { pl: cs.paddingLeft, pr: cs.paddingRight, pt: cs.paddingTop, pb: cs.paddingBottom, dx: c.left + c.width / 2 - (r.left + r.width / 2), dy: c.top + c.height / 2 - (r.top + r.height / 2), h: r.height };
  });
  expect(m.pl, "padding left = right").toBe(m.pr);
  expect(m.pt, "padding top = bottom").toBe(m.pb);
  expect(Math.abs(m.dx), "horizontal centre").toBeLessThanOrEqual(1);
  expect(Math.abs(m.dy), "vertical centre").toBeLessThanOrEqual(1);
  return m;
}

for (const w of WIDTHS) {
  test(`home sections at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    for (const locale of ["te", "en"] as const) {
      await page.goto(`/${locale}`);
      await noSideScroll(page);

      // Hero: photos cross-fade (every 5 s), see-through header over it at the top of the page.
      const heroSec = page.getByTestId("hero");
      // The hero fills the whole first screen (no white strip below it), with no OPD status tile.
      const hb = (await heroSec.boundingBox())!;
      expect(Math.abs(hb.y + hb.height - 900), "hero reaches the bottom of the screen").toBeLessThanOrEqual(1);
      await expect(heroSec.getByText(/OPD:|ఓపీడీ:/)).toHaveCount(0);
      // No dots or pause button; the photo still changes by itself every 5 seconds.
      await expect(heroSec.locator("button")).toHaveCount(1); // only "Book appointment"
      await expect(heroSec.getByTestId("hero-book")).toBeVisible();
      if (w === 1440 && locale === "en") await expect(heroSec.getByTestId("hero-slides")).toHaveAttribute("data-active", "1", { timeout: 8_000 });
      await expect(page.getByTestId("site-header")).toHaveAttribute("data-overlay", "true");
      await expect(heroSec.getByTestId("hero-actions").locator(":scope > *")).toHaveCount(2);
      await expect(heroSec.getByRole("combobox")).toBeVisible();
      for (const id of ["hero-book", "hero-book-test"]) await expect(heroSec.getByTestId(id)).toBeVisible();
      if (w >= 768) await expect(page.getByTestId("ist-clock")).toContainText(/\d:\d\d/);
      await page.screenshot({ path: `${SHOTS}/hero-${locale}-${w}.png` });

      // Patients speak: two rows that move by themselves (CSS animation), no scrollbars.
      const speak = page.getByTestId("patients-speak");
      await expect(speak.locator("[data-row]")).toHaveCount(2);
      await expect(speak.locator("[data-tile=photo]").first()).toBeVisible();
      await speak.scrollIntoViewIfNeeded();
      await page.locator('section[aria-labelledby="h-stories"]').screenshot({ path: `${SHOTS}/patients-speak-${locale}-${w}.png` });

      // Today: the doctors in OPD as a drifting photo strip, each with a live Now / Later / Done mark.
      const opd = page.getByTestId("opd-now");
      await expect(opd.locator("[data-doctor]").first()).toBeVisible();
      await opd.scrollIntoViewIfNeeded();
      await expect(opd.locator("[data-dynamic]").first()).toBeVisible();
      await opd.screenshot({ path: `${SHOTS}/opd-now-${locale}-${w}.png` });

      // Find a doctor in 3 taps: problem -> day -> doctors (each with Book).
      const finder = page.getByTestId("doctor-finder");
      await finder.scrollIntoViewIfNeeded();
      await finder.locator("[data-problem=heart]").click();
      const results = finder.getByTestId("finder-results");
      await expect(results.locator("[data-row], p").first()).toBeVisible();
      await expect(results).not.toContainText(/Finding|వెతుకుతున్నాం/);
      await finder.screenshot({ path: `${SHOTS}/finder-${locale}-${w}.png` });

      // Health packages: an open price list (no panel or banner).
      const pkg = page.locator('section[aria-labelledby="h-pkg"]');
      await expect(pkg.locator("[data-row]")).toHaveCount(4);
      await pkg.scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      await pkg.screenshot({ path: `${SHOTS}/packages-${locale}-${w}.png` });

      // Departments: live "Open now / Opens at / Done for today" badges.
      await expect(page.locator("[data-open]").first()).toBeVisible();

      const ins = page.locator('section[aria-labelledby="h-schemes"]');
      await expect(ins.getByTestId("insurer-marquee")).toBeVisible();
      await expect(ins.getByTestId("scheme-rows").locator("[data-row]").first()).toBeVisible();
      await centred(ins.getByTestId("insurance-desk"));
      await ins.screenshot({ path: `${SHOTS}/insurance-${locale}-${w}.png` });

      const em = page.getByTestId("emergency-banner");
      const btns = em.getByTestId("emergency-actions").locator("a");
      await expect(btns).toHaveCount(2);
      const [a, b] = [await btns.nth(0).boundingBox(), await btns.nth(1).boundingBox()];
      expect(Math.abs(a!.height - b!.height), "equal button heights").toBeLessThanOrEqual(0.5);
      expect(Math.abs(a!.width - b!.width), "equal button widths").toBeLessThanOrEqual(0.5);
      // One gap of 12px between the buttons (side by side or stacked).
      const gap = w < 640 ? b!.y - (a!.y + a!.height) : b!.x - (a!.x + a!.width);
      expect(Math.round(gap)).toBe(12);
      for (const i of [0, 1]) await centred(btns.nth(i));
      // Heading, text and buttons share one left edge.
      const text = em.getByTestId("emergency-text");
      const lefts = await text.evaluate((el) => [...el.querySelectorAll("p, h2, [data-testid=emergency-actions]")].map((n) => Math.round(n.getBoundingClientRect().left)));
      expect(new Set(lefts).size, `left edges ${lefts}`).toBe(1);
      // Phones: photo above the text.
      if (w < 768) {
        const [p, t] = [await em.getByTestId("emergency-photo").boundingBox(), await text.boundingBox()];
        expect(p!.y + p!.height).toBeLessThanOrEqual(t!.y);
        expect(Math.round(a!.width)).toBe(Math.round(t!.width));
      }
      await em.screenshot({ path: `${SHOTS}/emergency-${locale}-${w}.png` });
    }
  });

  test(`department timings at ${w}px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto(DEPT);
    await noSideScroll(page);
    const sec = page.locator("#timings");
    if (w < 768) {
      await expect(sec.locator('[data-list="timetable"]')).toBeHidden();
      const ds = sec.getByTestId("day-schedule");
      await expect(ds).toBeVisible();
      const chips = ds.getByRole("radio");
      await expect(chips).toHaveCount(7);
      await expect(chips.first()).toHaveAttribute("aria-checked", "true");
      // Chips wrap (no sideways scroll): every chip inside the list's width.
      const box = (await ds.boundingBox())!;
      for (const c of await chips.all()) {
        const b = (await c.boundingBox())!;
        expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
      }
      const rows = ds.getByTestId("day-rows");
      const before = await rows.getAttribute("data-selected");
      await sec.screenshot({ path: `${SHOTS}/dept-timings-${w}-today.png` });
      await chips.nth(1).click();
      await expect(chips.nth(1)).toHaveAttribute("aria-checked", "true");
      await expect(rows).not.toHaveAttribute("data-selected", before!);
      await sec.screenshot({ path: `${SHOTS}/dept-timings-${w}-tomorrow.png` });
    } else {
      await expect(sec.locator('[data-list="timetable"]')).toBeVisible();
      await expect(sec.getByTestId("day-schedule")).toBeHidden();
      await sec.screenshot({ path: `${SHOTS}/dept-timings-${w}.png` });
    }
  });
}

// Whole home page (motion off, so the scroll reveal does not hide sections in a still capture).
for (const w of [1440, 390] as const) {
  test(`home full page at ${w}px`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: w, height: 900 });
    await page.goto("/en");
    await noSideScroll(page);
    await page.screenshot({ path: `${SHOTS}/home-full-en-${w}.png`, fullPage: true });
  });
}
