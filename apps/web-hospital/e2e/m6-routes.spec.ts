import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { NOINDEX, STATIC_ROUTES } from "../src/lib/routes";
import { M6_PAGES, pagePath, quietPopup } from "./helpers";

/**
 * M6 proof (PLAN.md): route inventory (every static page answers 200 in te and en, with no untranslated
 * message keys on screen), zero broken internal links, and the SEO artefacts (sitemap with hreflang,
 * robots, JSON-LD). Careers is outside Phase 1 and must answer 404.
 */
const LOCALES = ["te", "en"] as const;
const en = JSON.parse(readFileSync(new URL("../../../packages/ui/messages/en.json", import.meta.url), "utf8")) as Record<string, unknown>;
// A message key left untranslated shows on screen as "<namespace>.<key>".
const RAW_KEY = new RegExp(`\\b(?:${Object.keys(en).join("|")})\\.[a-zA-Z_][\\w.]*\\b`);

test.beforeEach(async ({ context }) => quietPopup(context));

for (const locale of LOCALES) {
  test(`route inventory (${locale}): every static page and M6 page type is 200 with no raw message keys`, async ({ page }) => {
    test.setTimeout(600_000);
    const paths = [...new Set([...STATIC_ROUTES, ...(await Promise.all(Object.values(M6_PAGES).map(pagePath)))])];
    const bad: string[] = [];
    for (const p of paths) {
      const r = await page.goto(`/${locale}${p}`, { waitUntil: "load" });
      if (r?.status() !== 200) {
        bad.push(`${locale}${p}: HTTP ${r?.status()}`);
        continue;
      }
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      const text = await page.locator("body").innerText();
      const raw = RAW_KEY.exec(text);
      if (raw) bad.push(`${locale}${p}: raw key "${raw[0]}"`);
      if (!(await page.locator("h1").count())) bad.push(`${locale}${p}: no H1`);
    }
    expect(bad, `${paths.length} pages checked`).toEqual([]);
  });
}

test("zero broken internal links across every static page (te and en)", async ({ page, request }) => {
  test.setTimeout(900_000);
  const links = new Map<string, string>(); // link -> first page it was found on
  for (const locale of LOCALES)
    for (const p of STATIC_ROUTES) {
      await page.goto(`/${locale}${p}`, { waitUntil: "load" });
      const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")!));
      for (const h of hrefs) {
        if (!h.startsWith("/") || h.startsWith("//") || h.startsWith("/v1/")) continue;
        const clean = h.split("#")[0]!;
        if (clean && !links.has(clean)) links.set(clean, `/${locale}${p}`);
      }
    }
  const broken: string[] = [];
  for (const [href, from] of links) {
    const r = await request.get(href, { maxRedirects: 5, failOnStatusCode: false });
    if (r.status() >= 400) broken.push(`${href} (HTTP ${r.status()}, linked from ${from})`);
  }
  test.info().annotations.push({ type: "links", description: `${links.size} unique internal links checked` });
  expect(links.size).toBeGreaterThan(100);
  expect(broken).toEqual([]);
});

test("SEO: sitemap with hreflang, robots, and valid JSON-LD", async ({ page, request }) => {
  const sm = await request.get("/sitemap.xml");
  expect(sm.status()).toBe(200);
  const xml = await sm.text();
  const indexable = STATIC_ROUTES.filter((p) => !NOINDEX.has(p));
  for (const p of indexable) expect(xml, `sitemap lists /te${p}`).toContain(`/te${p}</loc>`);
  for (const p of NOINDEX) expect(xml, `sitemap leaves out ${p}`).not.toContain(`/te${p}</loc>`);
  expect(xml).toMatch(/hreflang="en"/);
  expect(xml).toMatch(/hreflang="te"/);
  expect(xml).not.toContain("/careers");
  expect((xml.match(/<url>/g) ?? []).length).toBeGreaterThan(400); // static pages + doctors, departments, tests, medicines...

  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(await robots.text()).toMatch(/Sitemap:\s*\S+\/sitemap\.xml/i);

  for (const p of ["/en/doctors/dr-s-venkata-rao", "/te/schemes/ayushman-bharat-pmjay", "/en/faqs", "/te/contact", "/en/book-test/test/2d-echo"]) {
    await page.goto(p);
    const blocks = await page.$$eval('script[type="application/ld+json"]', (s) => s.map((x) => x.textContent ?? ""));
    expect(blocks.length, `${p} has JSON-LD`).toBeGreaterThan(0);
    for (const b of blocks) expect(() => JSON.parse(b), `${p} JSON-LD parses`).not.toThrow();
    const alt = await page.$$eval('link[rel="alternate"][hreflang]', (l) => l.map((x) => x.getAttribute("hreflang")));
    expect(alt, `${p} hreflang links`).toEqual(expect.arrayContaining(["te", "en"]));
  }
});

test("careers is outside Phase 1: its pages are 404 and nothing links to them", async ({ request }) => {
  for (const p of ["/te/careers", "/en/careers", "/te/careers/staff-nurse"]) expect((await request.get(p, { failOnStatusCode: false })).status(), p).toBe(404);
});
