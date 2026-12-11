"use client";

import { useCallback } from "react";
import type { SuggestHit } from "@nmh/ui/shell/search-box";

type Hit = { type: string; slug: string | null; titleTe: string; titleEn: string };
const PATH: Record<string, string> = { department: "departments", doctor: "doctors", service: "services", package: "packages" };

/** Type-ahead for doctors, departments, services and packages (the header and the home hero search). */
export function useSuggest(locale: string, typeLabels: Record<string, string>) {
  return useCallback(
    async (q: string, signal: AbortSignal): Promise<SuggestHit[]> => {
      const r = await fetch(`/v1/public/search/suggest?q=${encodeURIComponent(q)}`, { signal, headers: { "x-nmh-portal": "web_hospital" } });
      if (!r.ok) return [];
      const { hits } = (await r.json()) as { hits: Hit[] };
      return hits
        .filter((h) => h.slug && PATH[h.type])
        .map((h) => ({ label: locale === "en" ? h.titleEn : h.titleTe, hint: typeLabels[h.type] ?? h.type, href: `/${locale}/${PATH[h.type]}/${h.slug}` }));
    },
    [locale, typeLabels],
  );
}

export const searchHrefFor = (locale: string) => (q: string) => `/${locale}/doctors${q ? `?q=${encodeURIComponent(q)}` : ""}`;
