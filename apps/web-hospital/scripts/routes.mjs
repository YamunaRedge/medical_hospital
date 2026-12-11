// Route inventory (M6 gate): every page of BUILD_PROMPT section 5 in Telugu and English, with its
// HTTP status and <h1>. Static routes come from src/lib/routes.ts (the same list as the sitemap);
// one sample of every dynamic page type is taken from the live API.
// Usage: node scripts/routes.mjs [baseUrl=http://localhost:3090] [apiUrl=http://localhost:4000] [--md out.md]
import { readFileSync, writeFileSync } from "node:fs";

const base = process.argv[2] ?? "http://localhost:3090";
const api = process.argv[3] ?? "http://localhost:4000";
const mdAt = process.argv.indexOf("--md");
const src = readFileSync(new URL("../src/lib/routes.ts", import.meta.url), "utf8");
const block = src.slice(src.indexOf("STATIC_ROUTES = ["), src.indexOf("] as const"));
const STATIC = [...block.matchAll(/^\s*"([^"]*)",/gm)].map((m) => m[1]);

const j = async (p) => (await fetch(`${api}${p}`)).json();
const first = async (p) => (await j(p)).items?.[0];
const [dept, doc, svc, pkg, test, cat, job, camp, schemes, med] = await Promise.all([
  first("/v1/public/departments"),
  first("/v1/public/doctors"),
  first("/v1/public/services"),
  first("/v1/public/packages"),
  first("/v1/public/lab-tests"),
  first("/v1/public/lab-categories"),
  first("/v1/public/jobs"),
  first("/v1/public/camps"),
  j("/v1/public/schemes").then((r) => r.items),
  first("/v1/public/medicines?limit=1"),
]);
const scheme = schemes.find((s) => s.slug !== "dr-ysr-aarogyasri");
const DYNAMIC = [
  [`/departments/${dept.slug}`, "Department page"],
  [`/doctors/${doc.slug}`, "Doctor profile"],
  [`/services/${svc.slug}`, "Service page"],
  [`/packages/${pkg.slug}`, "Package page"],
  [`/careers/${job.slug}`, "Job page"],
  [`/camps/${camp.slug}`, "Camp page"],
  [`/schemes/${scheme.slug}`, "Scheme page"],
  [`/book-test/category/${cat.slug}`, "Test store: category"],
  [`/book-test/test/${test.slug}`, "Test store: test page"],
  [`/book-test/package/${pkg.slug}`, "Test store: package page"],
  [`/pharmacy/category/${med.form}`, "Pharmacy: category"],
  [`/pharmacy/medicine/${med.slug}`, "Pharmacy: medicine page"],
  ["/book-test/orders/ORDER-ID-SAMPLE", "Test store: order tracking (sign-in gate)"],
  ["/pharmacy/orders/ORDER-ID-SAMPLE", "Pharmacy: order tracking (sign-in gate)"],
  ["/this-page-does-not-exist", "Branded 404 (expects 404)"],
];

const h1 = (html) => (/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const rows = [];
let failed = 0;
for (const [path, label] of [...STATIC.map((p) => [p, ""]), ...DYNAMIC]) {
  const out = { path: path || "/", label };
  for (const locale of ["te", "en"]) {
    const r = await fetch(`${base}/${locale}${path}`, { redirect: "manual", headers: { cookie: "nmh_consent=essential" } });
    const body = r.status === 200 || r.status === 404 ? await r.text() : "";
    const expect = path === "/this-page-does-not-exist" ? 404 : 200;
    out[locale] = r.status;
    out[`${locale}H1`] = h1(body).slice(0, 48);
    out[`${locale}Lang`] = /<html[^>]*lang="(te|en)"/.exec(body)?.[1] ?? "";
    if (r.status !== expect || (expect === 200 && (!out[`${locale}H1`] || out[`${locale}Lang`] !== locale))) failed++;
  }
  rows.push(out);
}

const lines = ["| # | Route | te | en | H1 (te) | H1 (en) |", "|---|---|---|---|---|---|", ...rows.map((r, i) => `| ${i + 1} | \`${r.path}\`${r.label ? ` (${r.label})` : ""} | ${r.te} | ${r.en} | ${r.teH1} | ${r.enH1} |`)];
console.log(lines.join("\n"));
console.log(`\n${rows.length} routes x 2 languages = ${rows.length * 2} requests; failures: ${failed}`);
if (mdAt > 0) writeFileSync(process.argv[mdAt + 1], `${lines.join("\n")}\n\n${rows.length} routes x 2 languages; failures: ${failed}\n`, "utf8");
process.exit(failed ? 1 : 0);
