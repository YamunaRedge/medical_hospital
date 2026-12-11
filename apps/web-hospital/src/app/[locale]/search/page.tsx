import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronRight, Search } from "lucide-react";
import { breadcrumbLd } from "@/components/info";
import { JsonLd } from "@/components/json-ld";
import { Band, PageHead } from "@/components/sections";
import { get } from "@/lib/api";
import { headOf, loadPage, pageMeta } from "@/lib/pages";

interface Hit {
  type: "department" | "doctor" | "service" | "labtest" | "faq";
  id: string;
  slug: string | null;
  titleTe: string;
  titleEn: string;
}

const hrefOf = (locale: string, h: Hit) =>
  h.type === "faq" || !h.slug ? `/${locale}/faqs` : h.type === "labtest" ? `/${locale}/book-test/test/${h.slug}` : `/${locale}/${{ department: "departments", doctor: "doctors", service: "services" }[h.type]}/${h.slug}`;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const head = headOf(await loadPage("hospital.search"), locale);
  // Result pages are not indexed: only the empty search page is.
  return { ...pageMeta(locale, "/search", head.title, head.summary), robots: { index: false, follow: true } };
}

/** Search results (server-rendered from ?q=, so it works without JavaScript). */
export default async function SearchPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const q = String((await searchParams).q ?? "").trim().slice(0, 80);
  const [t, tc, page] = await Promise.all([getTranslations("search"), getTranslations("common"), loadPage("hospital.search")]);
  const head = headOf(page, locale);
  const hits = q.length >= 2 ? (await get<{ hits: Hit[] }>("/v1/public/search", { params: { query: { q, limit: 40 } }, revalidate: 30 })).hits : [];
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: head.title }];
  return (
    <>
      <JsonLd data={breadcrumbLd(crumbs, locale, "/search")} />
      <PageHead crumbs={crumbs} title={head.title} summary={head.summary} />
      <Band>
        <form action={`/${locale}/search`} method="get" role="search" className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <label className="sr-only" htmlFor="q">
            {t("label")}
          </label>
          <input id="q" name="q" type="search" defaultValue={q} placeholder={t("placeholder")} className="h-14 w-full rounded-base border border-line bg-white px-4 text-body outline-none focus-visible:border-navy focus-visible:ring-2 focus-visible:ring-navy/30" />
          <button type="submit" className="inline-flex h-14 min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base bg-navy px-5 text-body font-semibold text-white hover:bg-navy-deep">
            <Search className="size-5" aria-hidden />
            {t("label")}
          </button>
        </form>
        <p className="mt-6 text-body text-muted-foreground" role="status" data-testid="search-status">
          {q.length < 2 ? t("start") : hits.length ? t("results", { count: hits.length, q }) : t("none", { q })}
        </p>
        {hits.length ? (
          <ul className="mt-4 divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="search-rows">
            {hits.map((h) => (
              <li key={`${h.type}-${h.id}`}>
                <Link prefetch={false} href={hrefOf(locale, h)} className="grid min-h-16 grid-cols-[var(--width-chip)_minmax(0,1fr)_24px] items-center gap-4 px-5 py-3 hover:bg-soft" data-row>
                  <span className="text-small font-semibold text-navy">{t(`types.${h.type}`)}</span>
                  <span className="min-w-0 truncate text-body font-semibold text-ink">{locale === "en" ? h.titleEn : h.titleTe}</span>
                  <ChevronRight className="size-5 text-navy" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </Band>
    </>
  );
}
