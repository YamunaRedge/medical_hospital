import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ChevronRight, Info } from "lucide-react";
import { breadcrumbLd, TextSections } from "@/components/info";
import { IntlScope } from "@/components/intl-scope";
import { JsonLd } from "@/components/json-ld";
import { Band, PageHead } from "@/components/sections";
import { MedicineBrowser } from "@/components/store/medicines";
import type { Medicine } from "@/lib/medicine";
import { get } from "@/lib/api";
import { headOf, infoMeta, loadPage, section } from "@/lib/pages";
import { onlinePharmacy } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return infoMeta("hospital.store-pharmacy", (await params).locale, "/pharmacy");
}

/**
 * Pharmacy store. ENABLE_ONLINE_PHARMACY on: online payment is offered at checkout. Off (default):
 * "Reserve for pick-up" only, paid at the hospital pharmacy counter (ASSUMPTIONS.md, the legal question).
 */
export default async function PharmacyHome({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, page, online, forms, initial] = await Promise.all([
    getTranslations("store"),
    getTranslations("common"),
    loadPage("hospital.store-pharmacy"),
    onlinePharmacy(),
    get<{ items: { form: string; count: number }[] }>("/v1/public/medicine-forms", { tags: ["medicines"] }).then((r) => r.items),
    get<{ items: Medicine[]; nextCursor: string | null }>("/v1/public/medicines", { params: { query: { limit: 24 } }, tags: ["medicines"], revalidate: 30 }),
  ]);
  const head = headOf(page, locale);
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: head.title }];
  const reserve = section(page, locale, "reserve");
  return (
    <>
      <JsonLd data={breadcrumbLd(crumbs, locale, "/pharmacy")} />
      <PageHead crumbs={crumbs} title={head.title} summary={head.summary} />
      {!online && reserve ? (
        <div className="page pt-6">
          <p className="flex items-start gap-3 rounded-panel bg-soft px-5 py-4 text-body" role="note" data-testid="reserve-mode">
            <Info className="mt-0.5 size-5 shrink-0 text-navy" aria-hidden />
            <span>
              <strong className="block text-ink">{reserve.heading}</strong>
              {reserve.paragraphs.join(" ")}
            </span>
          </p>
        </div>
      ) : null}
      <TextSections page={page} locale={locale} skip={["reserve"]} />
      <Band labelledBy="h-forms">
        <h2 id="h-forms" className="text-h2 font-bold text-ink">
          {t("categories")}
        </h2>
        <ul className="mt-6 grid gap-x-8 rounded-panel bg-white px-5 ring-1 ring-line sm:grid-cols-2 lg:grid-cols-3">
          {forms.map((f) => (
            <li key={f.form} className="border-b border-line">
              <Link prefetch={false} href={`/${locale}/pharmacy/category/${f.form}`} className="flex min-h-14 items-center justify-between gap-3 text-body font-medium text-ink hover:text-navy">
                <span>{t.has(`forms.${f.form}`) ? t(`forms.${f.form}` as never) : f.form}</span>
                <span className="inline-flex items-center gap-1 text-small text-muted-foreground">
                  {f.count}
                  <ChevronRight className="size-4 text-navy" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Band>
      <Band tone="soft">
        <IntlScope ns={["store"]}>
          <MedicineBrowser base={`/${locale}/pharmacy`} initial={initial} />
        </IntlScope>
      </Band>
    </>
  );
}
