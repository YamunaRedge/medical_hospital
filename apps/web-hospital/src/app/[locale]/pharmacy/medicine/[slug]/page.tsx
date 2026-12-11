import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { breadcrumbLd } from "@/components/info";
import { IntlScope } from "@/components/intl-scope";
import { JsonLd } from "@/components/json-ld";
import { Band, Disclaimer, PageHead, Panel } from "@/components/sections";
import { AddToCart } from "@/components/store/cart";
import { MedicineRow } from "@/components/store/medicines";
import { ApiNotFound, get } from "@/lib/api";
import { rupees, tx } from "@/lib/format";
import { medName, type Medicine } from "@/lib/medicine";
import { pageMeta } from "@/lib/pages";

export const revalidate = 30;
type Detail = Medicine & { descriptionTe: string | null; descriptionEn: string | null; substitutes: Medicine[] };

async function load(slug: string) {
  try {
    return await get<Detail>(`/v1/public/medicines/${slug}` as "/v1/public/medicines/{slug}", { tags: ["medicines"], revalidate: 30 });
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const m = await load(slug);
  return pageMeta(locale, `/pharmacy/medicine/${slug}`, medName(m, locale), `${m.genericName} · ${rupees(m.mrpPaise)}`);
}

export default async function MedicinePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [m, t, tc, tp] = await Promise.all([load(slug), getTranslations("store"), getTranslations("common"), getTranslations("pages")]);
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tp("pharmacy"), href: `/${locale}/pharmacy` }, { label: t(`forms.${m.form}` as never), href: `/${locale}/pharmacy/category/${m.form}` }, { label: medName(m, locale) }];
  const facts = [
    [t("generic"), `${m.genericName} ${m.strength}`],
    ...(m.packSize ? [[t("pack"), m.packSize]] : []),
    [t("price"), rupees(m.mrpPaise)],
    [t("rx"), m.rxRequired ? t("rxRequired") : t("noRx")],
    ["", m.inStock ? t("inStock") : t("outStock")],
  ];
  return (
    <>
      <JsonLd data={[breadcrumbLd(crumbs, locale, `/pharmacy/medicine/${slug}`), { "@context": "https://schema.org", "@type": "Drug", name: m.brandName, nonProprietaryName: m.genericName, prescriptionStatus: m.rxRequired ? "https://schema.org/PrescriptionOnly" : "https://schema.org/OTC" }]} />
      <PageHead crumbs={crumbs} title={medName(m, locale)} summary={`${m.genericName} · ${m.strength}`}>
        <IntlScope ns={["store"]}>
          <AddToCart kind="pharmacy" item={{ medicineId: m.id }} testId="add-medicine" />
        </IntlScope>
      </PageHead>
      <Band>
        <div className="two-col">
          <Panel className="self-start">
            <dl className="divide-y divide-line">
              {facts.map(([k, v]) => (
                <div key={`${k}${v}`} className="flex justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="text-right font-semibold text-ink">{v}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <div className="min-w-0 space-y-6">
            {tx(m, "description", locale) ? <p className="text-body leading-relaxed">{tx(m, "description", locale)}</p> : null}
            {m.substitutes.length ? (
              <section aria-labelledby="h-subs">
                <h2 id="h-subs" className="text-h3 font-bold">
                  {t("substitutes")}
                </h2>
                <IntlScope ns={["store"]}>
                  <ul className="mt-3 divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="medicine-rows">
                    {m.substitutes.map((s) => (
                      <MedicineRow key={s.id} m={s} base={`/${locale}/pharmacy`} />
                    ))}
                  </ul>
                </IntlScope>
              </section>
            ) : null}
          </div>
        </div>
      </Band>
      <Disclaimer text={tc("disclaimer")} />
    </>
  );
}
