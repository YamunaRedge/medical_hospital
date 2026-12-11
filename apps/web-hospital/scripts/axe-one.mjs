// Dev helper: axe details for one page. Usage: node scripts/axe-one.mjs <path> [width]
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "@playwright/test";

const [path = "/en/book", w = "390"] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(w), height: 900 } });
await ctx.addInitScript(() => localStorage.setItem("nmh_booking_popup_v1", "closed"));
const page = await ctx.newPage();
await page.goto((process.env.SITE_URL ?? "http://localhost:3090") + path, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
for (const v of r.violations.filter((x) => x.impact === "serious" || x.impact === "critical"))
  for (const n of v.nodes.slice(0, 4)) console.log(`${v.id}: ${n.html.slice(0, 140)}\n   ${n.failureSummary?.split("\n").slice(1, 2).join(" ")}`);
await browser.close();
