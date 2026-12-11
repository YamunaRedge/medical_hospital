// Link checker (M6 gate): crawls the site from both home pages, follows every internal link
// (href starting with "/" on this origin, outside /v1 and /_next), and reports any that does not
// answer 200. Every page found is checked once; the crawl stops at --max pages.
// Usage: node scripts/links.mjs [baseUrl=http://localhost:3090] [--max 4000] [--concurrency 8]
const base = process.argv[2]?.startsWith("http") ? process.argv[2] : "http://localhost:3090";
const arg = (k, d) => {
  const i = process.argv.indexOf(k);
  return i > 0 ? Number(process.argv[i + 1]) : d;
};
const MAX = arg("--max", 4000);
const CONC = arg("--concurrency", 8);

const seen = new Map(); // url -> status
const from = new Map(); // url -> first page that links to it
const queue = ["/te", "/en", "/sitemap.xml", "/robots.txt"];
for (const u of queue) seen.set(u, null);
const broken = [];
let checked = 0;
let links = 0;

const internal = (href) => {
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  const u = new URL(href, base);
  if (/^\/(v1|_next|api)\//.test(u.pathname) || /\.(png|jpe?g|webp|svg|ico|pdf|ics|js|css|woff2?)$/i.test(u.pathname)) return null;
  return u.pathname + u.search;
};

async function visit(path) {
  let status = 0;
  let html = "";
  try {
    const r = await fetch(base + path, { redirect: "follow", headers: { cookie: "nmh_consent=essential; nmh_locale=te" } });
    status = r.status;
    if (status === 200 && (r.headers.get("content-type") ?? "").includes("text/html")) html = await r.text();
    else await r.arrayBuffer();
  } catch (e) {
    status = `ERR ${e.message}`;
  }
  seen.set(path, status);
  checked++;
  if (status !== 200) broken.push({ path, status, from: from.get(path) ?? "(start)" });
  for (const m of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
    links++;
    const p = internal(m[1].replaceAll("&amp;", "&"));
    if (p && !seen.has(p) && seen.size < MAX) {
      seen.set(p, null);
      from.set(p, path);
      queue.push(p);
    }
  }
}

const t0 = Date.now();
await Promise.all(
  Array.from({ length: CONC }, async () => {
    while (queue.length) await visit(queue.shift());
  }),
);
console.log(`Crawled ${checked} pages (${links} links followed) from ${base} in ${((Date.now() - t0) / 1000).toFixed(1)} s.`);
if (seen.size >= MAX) console.log(`Stopped at the --max limit of ${MAX} pages.`);
if (broken.length) {
  console.log(`BROKEN: ${broken.length}`);
  for (const b of broken.slice(0, 50)) console.log(`  ${b.status}  ${b.path}   (linked from ${b.from})`);
  process.exit(1);
}
console.log("Broken internal links: 0");
