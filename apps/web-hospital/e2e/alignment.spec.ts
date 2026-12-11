import { expect, test } from "@playwright/test";
import { M6_PAGES, PAGES, pagePath, quietPopup } from "./helpers";

/**
 * BUILD_PROMPT 10.5 (alignment is a bug, not polish), at 360/390/768/1024/1280/1440 px in te and en:
 *  - no horizontal overflow;
 *  - every page band (.page: utility strip, header, sections, footer) has the same content left edge,
 *    and each H1 starts on it;
 *  - in every table/list ([data-list] with [data-row] rows) the columns line up within 1 px.
 */
const WIDTHS = [360, 390, 768, 1024, 1280, 1440];
const LOCALES = ["te", "en"] as const;

test.beforeEach(async ({ context }) => quietPopup(context));

for (const [name, where] of Object.entries({ ...PAGES, ...M6_PAGES })) {
  for (const locale of LOCALES) {
    test(`${name} (${locale}): no overflow, shared left edge, aligned columns`, async ({ page }) => {
      test.setTimeout(180_000);
      const path = await pagePath(where);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        // "load" + fonts, not "networkidle": link prefetching keeps the network busy on long lists.
        await page.goto(`/${locale}${path}`, { waitUntil: "load" });
        await page.evaluate(() => document.fonts.ready);
        const m = await page.evaluate(() => {
          const visible = (el: Element) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
          };
          const contentLeft = (el: Element) => el.getBoundingClientRect().left + parseFloat(getComputedStyle(el).paddingLeft);
          const bands = [...document.querySelectorAll(".page")].filter(visible).filter((el) => !el.closest("[role=dialog],[data-testid=mobile-menu]")).map((el) => Math.round(contentLeft(el) * 10) / 10);
          const h1 = [...document.querySelectorAll("h1:not([data-align=center])")].filter(visible).map((el) => Math.round(el.getBoundingClientRect().left * 10) / 10);
          const lists = [...document.querySelectorAll("[data-list]")].filter(visible).map((list) => {
            const rows = [...list.querySelectorAll("[data-row]")].filter(visible);
            // Column x positions per row, relative to the row (lists may flow in two columns),
            // of its visible direct children, grouped by column count.
            const cols = rows.map((r) => {
              const x0 = r.getBoundingClientRect().left;
              return [...r.children].filter(visible).map((c) => Math.round((c.getBoundingClientRect().left - x0) * 10) / 10);
            });
            const byCount = new Map<number, number[][]>();
            for (const c of cols) byCount.set(c.length, [...(byCount.get(c.length) ?? []), c]);
            let worst = 0;
            for (const group of byCount.values()) for (let i = 0; i < (group[0]?.length ?? 0); i++) {
              const xs = group.map((g) => g[i]!);
              worst = Math.max(worst, Math.max(...xs) - Math.min(...xs));
            }
            return { list: list.getAttribute("data-list"), rows: rows.length, worst };
          });
          return { overflow: document.documentElement.scrollWidth - window.innerWidth, bands, h1, lists };
        });
        const at = `${locale}${path || "/"} @${width}px`;
        expect(m.overflow, `horizontal overflow ${at}`).toBeLessThanOrEqual(0);
        const edge = Math.min(...m.bands);
        expect(Math.max(...m.bands) - edge, `page bands' left edges ${at}: ${[...new Set(m.bands)].join(", ")}`).toBeLessThanOrEqual(1);
        for (const x of m.h1) expect(Math.abs(x - edge), `H1 left edge ${at}`).toBeLessThanOrEqual(1);
        for (const l of m.lists) expect(l.worst, `columns of ${l.list} (${l.rows} rows) ${at}`).toBeLessThanOrEqual(1);
      }
    });
  }
}
