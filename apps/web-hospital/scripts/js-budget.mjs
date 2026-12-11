// JS budget (BUILD_PROMPT 10.4: home page JS under 180 KB gzipped). Loads the page from a
// production server, collects every <script src> it references (the JS a first visit downloads),
// gzips each one and prints the total. Exits 1 over budget.
// Usage: node scripts/js-budget.mjs [url] [budgetKB]
import { gzipSync } from "node:zlib";

const url = process.argv[2] ?? "http://localhost:3090/te";
const budget = Number(process.argv[3] ?? 180) * 1024;
const html = await (await fetch(url)).text();
// noModule scripts (Next's legacy polyfills) are never downloaded by modern browsers: not counted.
const tags = [...html.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1]);
const srcs = [...new Set(tags.filter((a) => !/\bnomodule\b/i.test(a)).map((a) => /\bsrc="([^"]+)"/.exec(a)?.[1]).filter(Boolean))];
const skipped = tags.filter((a) => /\bnomodule\b/i.test(a)).length;
// Inline <script> bodies are the RSC data payload (page content as JSON), reported separately.
const inline = [...html.matchAll(/<script(?![^>]*src=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("");
let total = 0;
const rows = [];
for (const s of srcs) {
  const body = Buffer.from(await (await fetch(new URL(s, url))).arrayBuffer());
  const gz = gzipSync(body, { level: 9 }).length;
  total += gz;
  rows.push([gz, s.split("/").pop()]);
}
const inlineGz = gzipSync(Buffer.from(inline)).length;
rows.sort((a, b) => b[0] - a[0]);
for (const [gz, name] of rows) console.log(`${(gz / 1024).toFixed(1).padStart(7)} KB  ${name}`);
console.log(`${srcs.length} script files: ${(total / 1024).toFixed(1)} KB gzipped JS; budget ${(budget / 1024).toFixed(0)} KB (${skipped} noModule polyfill script(s) not counted; inline RSC data ${(inlineGz / 1024).toFixed(1)} KB gz, not JS)`);
process.exit(total > budget ? 1 : 0);
