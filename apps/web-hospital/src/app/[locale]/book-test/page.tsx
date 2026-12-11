import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { breadcrumbLd, TextSections } from "@/components/info";
import { IntlScope } from "@/components/intl-scope";
import { JsonLd } from "@/components/json-ld";
import { Band, PageHead } from "@/components/sections";
import { AddToCart } from "@/components/store/cart";
import { TestRows } from "@/components/store/test-rows";
import { get } from "@/lib/api";
import { rupees, tx } from "@/lib/format";
import { headOf, infoMeta, loadPage } from "@/lib/pages";
import type { LabCategory, LabTest } from "@/lib/store";
import type { Package } from "@/lib/types";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return infoMeta("hospital.store-tests", (await params).locale, "/book-test");
}

export default async function BookTestHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, page, cats, tests, packages] = await Promise.all([
    getTranslations("store"),
    getTranslations("common"),
    loadPage("hospital.store-tests"),
    get<{ items: LabCategory[] }>("/v1/public/lab-categories", { tags: ["labtests"] }).then((r) => r.items),
    get<{ items: LabTest[] }>("/v1/public/lab-tests", { tags: ["labtests"] }).then((r) => r.items),
    get<{ items: Package[] }>("/v1/public/packages", { tags: ["packages"] }).then((r) => r.items),
  ]);
  const head = headOf(page, locale);
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: head.title }];
  const count = new Map<string, number>();
  for (const x of tests) count.set(x.categoryId, (count.get(x.categoryId) ?? 0) + 1);
  // "Popular": the most common everyday tests (lowest price first) until the hospital ranks them.
  const popular = [...tests].sort((a, b) => a.pricePaise - b.pricePaise).slice(0, 12);
  return (
    <>
      <JsonLd data={breadcrumbLd(crumbs, locale, "/book-test")} />
      <PageHead crumbs={crumbs} title={head.title} summary={head.summary} />
      <TextSections page={page} locale={locale} />
      <Band labelledBy="h-cats">
        <h2 id="h-cats" className="text-h2 font-bold text-ink">
          {t("categories")}
        </h2>
        <ul className="mt-6 grid gap-x-8 rounded-panel bg-white px-5 ring-1 ring-line sm:grid-cols-2 lg:grid-cols-3">
          {cats.map((c) => (
            <li key={c.id} className="border-b border-line">
              <Link prefetch={false} href={`/${locale}/book-test/category/${c.slug}`} className="flex min-h-14 items-center justify-between gap-3 text-body font-medium text-ink hover:text-navy">
                <span className="min-w-0 truncate">{tx(c, "name", locale)}</span>
                <span className="inline-flex items-center gap-1 text-small text-muted-foreground">
                  {count.get(c.id) ?? 0}
                  <ChevronRight className="size-4 text-navy" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Band>
      <Band tone="soft" labelledBy="h-pk">
        <h2 id="h-pk" className="text-h2 font-bold text-ink">
          {t("packages")}
        </h2>
        <IntlScope ns={["store"]}>
          <ul className="mt-6 divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="package-rows">
            {packages.slice(0, 12).map((p) => (
              <li key={p.id} className="grid grid-cols-[minmax(0,1fr)_var(--width-price)] items-center gap-x-4 gap-y-2 px-5 py-4 md:grid-cols-[minmax(0,1fr)_var(--width-price)_var(--width-btn)]" data-row>
                <div className="min-w-0">
                  <Link prefetch={false} href={`/${locale}/book-test/package/${p.slug}`} className="block truncate text-body font-semibold text-ink hover:text-navy hover:underline">
                    {tx(p, "name", locale)}
                  </Link>
                  <p className="truncate text-small text-muted-foreground">{tx(p, "summary", locale)}</p>
                </div>
                <span className="text-right text-body font-semibold tabular-nums">{rupees(p.pricePaise)}</span>
                <div className="col-span-2 md:col-span-1">
                  <AddToCart kind="lab" item={{ packageId: p.id }} />
                </div>
              </li>
            ))}
          </ul>
        </IntlScope>
      </Band>
      <Band labelledBy="h-pop">
        <h2 id="h-pop" className="text-h2 font-bold text-ink">
          {t("allTests")}
        </h2>
        <div className="mt-6">
          <TestRows tests={popular} locale={locale} />
        </div>
      </Band>
    </>
  );
}
