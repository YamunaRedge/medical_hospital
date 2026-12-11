import "server-only";
import type { AzItem, AzTab } from "@/components/az-index";
import { get } from "./api";
import { tx } from "./format";
import type { Department, Service } from "./types";

/**
 * A to Z data from the public API: departments, diseases (each department's "conditions we treat",
 * linking to that department) and treatments (services). Sorted and grouped by the English name.
 */
export async function loadAz(locale: string): Promise<Record<AzTab, AzItem[]>> {
  const en = locale === "en";
  const h = (p: string) => `/${locale}${p}`;
  const [departments, services] = await Promise.all([
    get<{ items: (Department & { conditions?: { en: string; te: string }[] | null })[] }>("/v1/public/departments", { tags: ["departments"] }).then((r) => r.items),
    get<{ items: Service[] }>("/v1/public/services", { tags: ["services"] }).then((r) => r.items),
  ]);
  const deptName = new Map(departments.map((d) => [d.id, tx(d, "name", locale)]));
  const diseases = new Map<string, AzItem>();
  for (const d of departments)
    for (const c of d.conditions ?? []) {
      const key = c.en.toLowerCase();
      if (diseases.has(key)) continue; // the first department listing it (display order) owns the link
      diseases.set(key, { key: `c-${key}`, name: en ? c.en : c.te, sub: en ? tx(d, "name", locale) : `${c.en} · ${tx(d, "name", locale)}`, sortKey: c.en, href: h(`/departments/${d.slug}#overview`) });
    }
  return {
    departments: departments.map((d) => ({ key: `d-${d.slug}`, name: tx(d, "name", locale), sub: en ? undefined : d.nameEn, sortKey: d.nameEn, href: h(`/departments/${d.slug}`) })),
    diseases: [...diseases.values()],
    treatments: services.map((s) => ({ key: `s-${s.slug}`, name: tx(s, "name", locale), sub: [en ? null : s.nameEn, deptName.get(s.departmentId)].filter(Boolean).join(" · "), sortKey: s.nameEn, href: h(`/services/${s.slug}`) })),
  };
}
