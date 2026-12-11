import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cn } from "@nmh/ui/lib/utils";
import { PackageCompare } from "@/components/package-compare";
import { Band, PageHead } from "@/components/sections";
import { get } from "@/lib/api";
import { rupees, tx } from "@/lib/format";
import type { Package } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "packages" });
  return { title: t("title"), description: t("summary"), alternates: { canonical: `/${locale}/packages`, languages: { te: "/te/packages", en: "/en/packages" } } };
}

export default async function Packages({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ purpose?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { purpose } = await searchParams;
  const [t, tc, ta, tn] = await Promise.all([getTranslations("packages"), getTranslations("common"), getTranslations("actions"), getTranslations("nav")]);
  const pkgs = await get<{ items: Package[] }>("/v1/public/packages", { tags: ["packages"] }).then((r) => r.items);
  const detail = await Promise.all(pkgs.map((p) => get<Package & { items: unknown[] }>(`/v1/public/packages/${p.slug}` as "/v1/public/packages/{slug}", { tags: ["packages"] }).catch(() => null)));
  const testCount = new Map(detail.filter(Boolean).map((d) => [d!.id, d!.items.length]));
  const purposes = t.raw("purposes") as Record<string, string>;
  const present = [...new Set(pkgs.map((p) => p.purposeKey))];
  const shown = pkgs.filter((p) => !purpose || p.purposeKey === purpose);
  const h = (p: string) => `/${locale}${p}`;

  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: h("") }, { label: tn("packages") }]} title={t("title")} summary={t("summary")} />
      <Band className="pt-8">
        <nav aria-label={t("purpose")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {[undefined, ...present].map((p) => (
            <Link
              key={p ?? "all"}
              href={p ? h(`/packages?purpose=${p}`) : h("/packages")}
              aria-current={purpose === p || (!purpose && !p) ? "page" : undefined}
              className={cn("inline-flex h-11 w-chip shrink-0 items-center justify-center truncate rounded-full border px-3 text-body", purpose === p || (!purpose && !p) ? "border-navy bg-navy text-white" : "border-line bg-white hover:border-navy")}
            >
              {p ? (purposes[p] ?? p) : t("all")}
            </Link>
          ))}
        </nav>
        <div className="mt-8">
          <PackageCompare
            locale={locale}
            labels={{ compare: t("compare"), compareTitle: t("compareTitle"), compareHint: t("compareHint"), compareClear: t("compareClear"), price: t("price"), mrp: t("mrp"), testsCol: t("included"), fasting: t("fasting"), report: t("report"), purpose: t("purpose"), knowMore: ta("knowMore") }}
            pkgs={shown.map((p) => ({
              id: p.id,
              slug: p.slug,
              name: tx(p, "name", locale),
              summary: tx(p, "summary", locale),
              price: rupees(p.pricePaise),
              mrp: p.mrpPaise && p.mrpPaise > p.pricePaise ? rupees(p.mrpPaise) : "",
              tests: testCount.get(p.id) ?? 0,
              fasting: p.fastingHours ? t("fastingHours", { hours: p.fastingHours }) : t("noFasting"),
              report: p.reportHours ? t("reportHours", { hours: p.reportHours }) : "",
              purpose: purposes[p.purposeKey] ?? p.purposeKey,
            }))}
          />
        </div>
      </Band>
    </>
  );
}
