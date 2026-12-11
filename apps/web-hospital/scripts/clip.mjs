// Dev helper: viewport screenshot (top of page) at one width. Usage: node scripts/clip.mjs <file> <path> <width> [height]
import { chromium } from "@playwright/test";

const [file, path = "/te", w = "1440", hgt = "500"] = process.argv.slice(2);
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: Number(w), height: Number(hgt) } });
await ctx.addInitScript(() => localStorage.setItem("nmh_booking_popup_v1", "closed"));
const page = await ctx.newPage();
await page.goto((process.env.SITE_URL ?? "http://localhost:3000") + path, { waitUntil: "networkidle" });
await page.screenshot({ path: file });
const broken = await page.$$eval("img", (imgs) => imgs.filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.currentSrc || i.src));
if (broken.length) console.log("broken images:", broken.slice(0, 5).join("\n"));
await browser.close();
