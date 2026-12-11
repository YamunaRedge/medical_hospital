// Dev helper: lists elements wider than the viewport. Usage: node scripts/overflow.mjs <path> [width]
import { chromium } from "@playwright/test";

const [path = "/te", w = "360"] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(w), height: 800 } });
await ctx.addInitScript(() => localStorage.setItem("nmh_booking_popup_v1", "closed"));
const page = await ctx.newPage();
await page.goto((process.env.SITE_URL ?? "http://localhost:3090") + path, { waitUntil: "load" });
const out = await page.evaluate(() => {
  const vw = document.documentElement.clientWidth;
  const res = [];
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect();
    if (r.width && r.right > vw + 0.5 && getComputedStyle(el).position !== "fixed") {
      res.push(`${Math.round(r.right - vw)}px  <${el.tagName.toLowerCase()} class="${(el.getAttribute("class") ?? "").slice(0, 90)}"> ${(el.textContent ?? "").trim().slice(0, 40)}`);
    }
  }
  return { scroll: document.documentElement.scrollWidth - vw, res: res.slice(0, 12) };
});
console.log(`overflow ${out.scroll}px`);
for (const l of out.res) console.log(l);
await browser.close();
