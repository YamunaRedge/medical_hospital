import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { breadcrumbLd } from "@/components/info";
import { IntlScope } from "@/components/intl-scope";
import { JsonLd } from "@/components/json-ld";
import { Band, Disclaimer, PageHead, Panel, Updated } from "@/components/sections";
import { AddToCart } from "@/components/store/cart";
import { ApiNotFound, get } from "@/lib/api";
import { rupees, stamp, tx } from "@/lib/format";
import { pageMeta } from "@/lib/pages";
import type { LabCategory, LabTest } from "@/lib/store";

export const revalidate = 60;

async function load(slug: string) {
  try {
    return await get<LabTest>(`/v1/public/lab-tests/${slug}` as "/v1/public/lab-tests/{slug}", { tags: ["labtests"] });
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const x = await load(slug);
  return pageMeta(locale, `/book-test/test/${slug}`, tx(x, "name", locale), `${tx(x, "sampleType", locale)} · ${rupees(x.pricePaise)}`);
}

export default async function TestPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [x, cats, t, tc, tp, tk] = await Promise.all([load(slug), get<{ items: LabCategory[] }>("/v1/public/lab-categories", { tags: ["labtests"] }).then((r) => r.items), getTranslations("store"), getTranslations("common"), getTranslations("pages"), getTranslations("packages")]);
  const cat = cats.find((c) => c.id === x.categoryId);
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tp("bookTest"), href: `/${locale}/book-test` }, ...(cat ? [{ label: tx(cat, "name", locale), href: `/${locale}/book-test/category/${cat.slug}` }] : []), { label: tx(x, "name", locale) }];
  const facts = [
    [t("price"), rupees(x.pricePaise)],
    [t("sample"), tx(x, "sampleType", locale)],
    [tk("fasting"), x.fastingHours ? tk("fastingHours", { hours: x.fastingHours }) : tk("noFasting")],
    [tk("report"), tk("reportHours", { hours: x.turnaroundHours })],
  ];
  return (
    <>
      <JsonLd data={[breadcrumbLd(crumbs, locale, `/book-test/test/${slug}`), { "@context": "https://schema.org", "@type": "MedicalTest", name: x.nameEn, offers: { "@type": "Offer", price: (x.pricePaise / 100).toFixed(0), priceCurrency: "INR" } }]} />
      <PageHead crumbs={crumbs} title={tx(x, "name", locale)} summary={`${x.code} · ${tx(x, "sampleType", locale)}`}>
        <IntlScope ns={["store"]}>
          <AddToCart kind="lab" item={{ labTestId: x.id }} testId="add-test" />
        </IntlScope>
      </PageHead>
      <Band>
        <div className="two-col">
          <Panel className="self-start">
            <dl className="divide-y divide-line">
              {facts.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right font-semibold text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <div className="min-w-0 space-y-4">
            {tx(x, "preparation", locale) ? <p className="text-body leading-relaxed">{tx(x, "preparation", locale)}</p> : null}
            <Updated label={tc("lastUpdated", { time: stamp(x.updatedAt, locale) })} />
          </div>
        </div>
      </Band>
      <Disclaimer text={tc("disclaimer")} />
    </>
  );
}
