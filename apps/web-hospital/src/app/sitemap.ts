import type { MetadataRoute } from "next";
import { get } from "@/lib/api";
import { hospitalSiteUrl } from "@/lib/deployment-urls";
import { CAREERS_LIVE, NOINDEX, STATIC_ROUTES } from "@/lib/routes";

export const revalidate = 3600;
const SITE = hospitalSiteUrl();

type Row = { slug: string; updatedAt?: string };
const entry = (path: string, lastModified?: string, priority = 0.6): MetadataRoute.Sitemap[number] => ({
  url: `${SITE}/te${path}`,
  lastModified: lastModified ? new Date(lastModified) : undefined,
  priority,
  // hreflang: each page in Telugu (default) and English.
  alternates: { languages: { te: `${SITE}/te${path}`, en: `${SITE}/en${path}` } },
});

async function rows(path: string, query?: Record<string, unknown>): Promise<Row[]> {
  try {
    return (await get<{ items: Row[] }>(path as "/v1/public/departments", { params: query ? { query } : undefined, revalidate: 3600 })).items;
  } catch {
    return [];
  }
}

/** Every public page in both languages (personal and system pages are left out). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [departments, doctors, services, packages, tests, labCats, jobs, camps, schemes] = await Promise.all([
    rows("/v1/public/departments"),
    rows("/v1/public/doctors"),
    rows("/v1/public/services"),
    rows("/v1/public/packages"),
    rows("/v1/public/lab-tests"),
    rows("/v1/public/lab-categories"),
    CAREERS_LIVE ? rows("/v1/public/jobs") : Promise.resolve([]),
    rows("/v1/public/camps"),
    rows("/v1/public/schemes"),
  ]);
  const medicines: Row[] = [];
  let cursor: string | null = null;
  for (let i = 0; i < 40; i++) {
    const page: { items: Row[]; nextCursor: string | null } = await get<{ items: Row[]; nextCursor: string | null }>("/v1/public/medicines", { params: { query: { limit: 60, ...(cursor ? { cursor } : {}) } }, revalidate: 3600 }).catch(() => ({ items: [], nextCursor: null }));
    medicines.push(...page.items);
    if (!(cursor = page.nextCursor)) break;
  }
  return [
    ...STATIC_ROUTES.filter((p) => !NOINDEX.has(p)).map((p) => entry(p, undefined, p === "" ? 1 : 0.7)),
    ...departments.map((r) => entry(`/departments/${r.slug}`, r.updatedAt, 0.8)),
    ...doctors.map((r) => entry(`/doctors/${r.slug}`, r.updatedAt, 0.8)),
    ...services.map((r) => entry(`/services/${r.slug}`, r.updatedAt)),
    ...packages.flatMap((r) => [entry(`/packages/${r.slug}`, r.updatedAt), entry(`/book-test/package/${r.slug}`, r.updatedAt, 0.5)]),
    ...tests.map((r) => entry(`/book-test/test/${r.slug}`, r.updatedAt, 0.5)),
    ...labCats.map((r) => entry(`/book-test/category/${r.slug}`, undefined, 0.5)),
    ...jobs.map((r) => entry(`/careers/${r.slug}`, r.updatedAt, 0.5)),
    ...camps.map((r) => entry(`/camps/${r.slug}`, r.updatedAt, 0.5)),
    ...schemes.filter((r) => r.slug !== "dr-ysr-aarogyasri").map((r) => entry(`/schemes/${r.slug}`, r.updatedAt, 0.5)),
    ...medicines.map((r) => entry(`/pharmacy/medicine/${r.slug}`, r.updatedAt, 0.4)),
  ];
}
