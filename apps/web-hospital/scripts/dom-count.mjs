// Dev helper: DOM element counts per page (Lighthouse warns above ~800, fails ~1400).
import { chromium } from "@playwright/test";

const paths = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 412, height: 823 } });
await ctx.addInitScript(() => localStorage.setItem("nmh_booking_popup_v1", "closed"));
const page = await ctx.newPage();
for (const p of paths) {
  await page.goto((process.env.SITE_URL ?? "http://localhost:3090") + p, { waitUntil: "load" });
  const r = await page.evaluate(() => {
    const all = document.querySelectorAll("body *").length;
    const parts = {};
    for (const s of ["header", "main", "footer", "[data-testid=mobile-bar]", "nav[aria-label='Quick links']", "aside"]) {
      const el = document.querySelector(s);
      parts[s] = el ? el.querySelectorAll("*").length : 0;
    }
    const svgs = document.querySelectorAll("svg *").length;
    return { all, svgs, parts };
  });
  console.log(p, JSON.stringify(r));
}
await browser.close();
