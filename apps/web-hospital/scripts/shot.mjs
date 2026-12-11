// Dev helper: full-page screenshots of a path at given widths.
// Usage: node scripts/shot.mjs <outDir> <path> [width ...]
import { chromium } from "@playwright/test";

const [outDir, path = "/te", ...widths] = process.argv.slice(2);
const base = process.env.SITE_URL ?? "http://localhost:3000";
const browser = await chromium.launch();
for (const w of widths.length ? widths.map(Number) : [390, 1440]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 1 });
  // The booking popup has already been seen, so it does not cover the screenshot.
  await ctx.addInitScript(() => localStorage.setItem("nmh_booking_popup_v1", "closed"));
  const page = await ctx.newPage();
  await page.goto(base + path, { waitUntil: "networkidle" });
  // Scroll through so lazy images load, then back to the top (the header shows again).
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 600) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
  const file = `${outDir}/${path.replace(/[/?=&]/g, "_")}-${w}.png`;
  await page.screenshot({ path: file, fullPage: true });
  console.log(file);
  await ctx.close();
}
await browser.close();
