// Screenshots for docs/screens (BUILD_PROMPT 10.3): key pages at 390 and 1440 px, te and en.
// JPEG, top of the page (first ~2.5 screens), so the repository stays small.
// Usage: node scripts/screens.mjs [outDir]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";

const out = process.argv[2] ?? "../../docs/screens";
const base = process.env.SITE_URL ?? "http://localhost:3090";
const pages = [
  ["home", ""],
  ["doctor-profile", "/doctors/dr-s-venkata-rao"],
  ["department", "/departments/cardiology"],
  ["services", "/services"],
  ["book", "/book"],
  ["doctors", "/doctors"],
  ["opd-today", "/opd-today"],
  ["departments", "/departments"],
  ["packages", "/packages"],
  ["queue", "/queue"],
  ["emergency", "/emergency"],
  ["ambulance", "/ambulance"],
];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => localStorage.setItem("nmh_booking_popup_v1", "closed"));
  const page = await ctx.newPage();
  for (const locale of ["te", "en"]) {
    for (const [name, path] of pages) {
      await page.goto(`${base}/${locale}${path}`, { waitUntil: "load" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (let y = 0; y < Math.min(document.body.scrollHeight, 4000); y += 500) {
          window.scrollTo(0, y);
          await new Promise((r) => setTimeout(r, 80));
        }
        window.scrollTo(0, 0);
      });
      await page.waitForTimeout(500);
      const file = `${out}/${name}-${locale}-${w}.jpg`;
      await page.screenshot({ path: file, type: "jpeg", quality: 70, fullPage: true, clip: { x: 0, y: 0, width: w, height: Math.round(h * 2.5) } });
      console.log(file);
    }
  }
  await ctx.close();
}
await browser.close();
