import { expect, test } from "@playwright/test";
import { quietPopup } from "./helpers";

/** About, Terms, Privacy and the Legal hub (2026-11-14), and the footer links to them. Screenshots: docs/screens/legal/. */
const SHOTS = "../../docs/screens/legal";
test.beforeEach(async ({ context }) => quietPopup(context));

const PAGES = [
  { path: "/about", min: 7 }, // story, what you find, promise, vision, safety, community, visiting
  { path: "/terms", min: 11 },
  { path: "/privacy", min: 11 },
  { path: "/legal", min: 0 },
];

for (const w of [1440, 390] as const) {
  for (const locale of ["en", "te"] as const) {
    test(`about, terms, privacy and legal at ${w}px (${locale})`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      for (const { path, min } of PAGES) {
        const res = await page.goto(`/${locale}${path}`);
        expect(res?.status(), path).toBe(200);
        await expect(page.locator("h1")).toBeVisible();
        if (min) expect(await page.locator("main h2").count(), `${path} sections`).toBeGreaterThanOrEqual(min);
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${path} side scroll`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `${SHOTS}${path}-${locale}-${w}.png`, fullPage: true });
      }
      expect(errors, "console errors").toEqual([]);
    });
  }
}

test("the Legal page lists every document and each link works; the footer links to About and Legal", async ({ page }) => {
  test.setTimeout(240_000); // a dev server compiles each linked page on first visit
  await page.goto("/en/legal");
  const docs = page.getByTestId("legal-docs").locator("[data-doc]");
  await expect(docs).toHaveCount(7);
  for (const href of await docs.evaluateAll((els) => els.map((e) => e.getAttribute("href")!))) {
    const r = await page.request.get(href);
    expect(r.status(), href).toBe(200);
  }
  const footer = page.locator("footer");
  for (const p of ["/about", "/terms", "/privacy", "/disclaimer", "/legal", "/contact"]) await expect(footer.locator(`a[href="/en${p}"]`).first()).toBeVisible();
  await footer.screenshot({ path: `${SHOTS}/footer-en-1440.png` });
});
