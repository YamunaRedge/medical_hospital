import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { M6_PAGES, PAGES, pagePath, quietPopup } from "./helpers";

/** axe (WCAG 2.1 A/AA): no serious or critical violation on any page type, in both languages, at phone and desktop width. */
test.beforeEach(async ({ context }) => quietPopup(context));

for (const [name, where] of Object.entries({ ...PAGES, ...M6_PAGES })) {
  for (const locale of ["te", "en"]) {
    test(`axe: ${name} (${locale})`, async ({ page }) => {
      const path = await pagePath(where);
      for (const width of [390, 1280]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(`/${locale}${path}`, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`), `${locale}${path} @${width}`).toEqual([]);
      }
    });
  }
}
