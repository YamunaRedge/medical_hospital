import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { breadcrumbLd } from "@/components/info";
import { IntlScope } from "@/components/intl-scope";
import { JsonLd } from "@/components/json-ld";
import { Band, Disclaimer, PageHead, Panel } from "@/components/sections";
import { AddToCart } from "@/components/store/cart";
import { ApiNotFound, get } from "@/lib/api";
import { lt, rupees, tx } from "@/lib/format";
import { pageMeta } from "@/lib/pages";
import type { Package } from "@/lib/types";

export const revalidate = 60;
type Item = { groupTe: string; groupEn: string; labelTe: string; labelEn: string; labTest: { id: string; slug: string; code: string } };
type Detail = Package & { items: Item[] };

async function load(slug: string) {
  try {
    return await get<Detail>(`/v1/public/packages/${slug}` as "/v1/public/packages/{slug}", { tags: ["packages", "labtests"] });
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await load(slug);
  return pageMeta(locale, `/book-test/package/${slug}`, tx(p, "name", locale), `${tx(p, "summary", locale)} · ${rupees(p.pricePaise)}`);
}

/** A health package in the Book Test store: price, the tests grouped, fasting, report time, add to cart. */
export default async function StorePackage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [p, t, tk, tc, tp] = await Promise.all([load(slug), getTranslations("store"), getTranslations("packages"), getTranslations("common"), getTranslations("pages")]);
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tp("bookTest"), href: `/${locale}/book-test` }, { label: tx(p, "name", locale) }];
  const groups = new Map<string, Item[]>();
  for (const i of p.items) groups.set(lt({ te: i.groupTe, en: i.groupEn }, locale), [...(groups.get(lt({ te: i.groupTe, en: i.groupEn }, locale)) ?? []), i]);
  return (
    <>
      <JsonLd data={breadcrumbLd(crumbs, locale, `/book-test/package/${slug}`)} />
      <PageHead crumbs={crumbs} title={tx(p, "name", locale)} summary={tx(p, "summary", locale)}>
        <IntlScope ns={["store"]}>
          <AddToCart kind="lab" item={{ packageId: p.id }} testId="add-package" />
        </IntlScope>
      </PageHead>
      <Band>
        <div className="two-col">
          <Panel className="self-start">
            <dl className="divide-y divide-line">
              {[
                [t("price"), rupees(p.pricePaise)],
                ...(p.mrpPaise && p.mrpPaise > p.pricePaise ? [[tk("mrp"), rupees(p.mrpPaise)]] : []),
                [tk("fasting"), p.fastingHours ? tk("fastingHours", { hours: p.fastingHours }) : tk("noFasting")],
                ...(p.reportHours ? [[tk("report"), tk("reportHours", { hours: p.reportHours })]] : []),
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right font-semibold text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <section aria-labelledby="h-inc" className="min-w-0">
            <h2 id="h-inc" className="text-h3 font-bold">
              {tk("included")} <span className="text-body font-medium text-muted-foreground">({tk("tests", { count: p.items.length })})</span>
            </h2>
            <div className="mt-3 space-y-4">
              {[...groups].map(([g, items]) => (
                <div key={g} className="rounded-panel bg-white ring-1 ring-line">
                  <p className="border-b border-line px-5 py-2 text-small font-semibold uppercase tracking-wide text-muted-foreground">{g}</p>
                  <ul className="divide-y divide-line">
                    {items.map((i) => (
                      <li key={i.labTest.id}>
                        <Link prefetch={false} href={`/${locale}/book-test/test/${i.labTest.slug}`} className="flex min-h-12 items-center justify-between gap-3 px-5 py-2 text-body hover:bg-soft">
                          <span className="min-w-0 truncate">{lt({ te: i.labelTe, en: i.labelEn }, locale)}</span>
                          <span className="shrink-0 text-small text-muted-foreground">{i.labTest.code}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      </Band>
      <Disclaimer text={tc("disclaimer")} />
    </>
  );
}
