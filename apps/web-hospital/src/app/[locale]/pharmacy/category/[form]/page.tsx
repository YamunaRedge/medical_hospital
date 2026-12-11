import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { breadcrumbLd } from "@/components/info";
import { IntlScope } from "@/components/intl-scope";
import { JsonLd } from "@/components/json-ld";
import { Band, PageHead } from "@/components/sections";
import { MedicineBrowser } from "@/components/store/medicines";
import { MEDICINE_FORMS, type Medicine } from "@/lib/medicine";
import { get } from "@/lib/api";
import { pageMeta } from "@/lib/pages";

export const revalidate = 60;
const valid = (f: string): f is (typeof MEDICINE_FORMS)[number] => (MEDICINE_FORMS as readonly string[]).includes(f);

export async function generateMetadata({ params }: { params: Promise<{ locale: string; form: string }> }): Promise<Metadata> {
  const { locale, form } = await params;
  if (!valid(form)) notFound();
  const t = await getTranslations({ locale, namespace: "store" });
  return pageMeta(locale, `/pharmacy/category/${form}`, t(`forms.${form}`));
}

export default async function MedicineCategory({ params }: { params: Promise<{ locale: string; form: string }> }) {
  const { locale, form } = await params;
  if (!valid(form)) notFound();
  setRequestLocale(locale);
  const [t, tc, tp, initial] = await Promise.all([getTranslations("store"), getTranslations("common"), getTranslations("pages"), get<{ items: Medicine[]; nextCursor: string | null }>("/v1/public/medicines", { params: { query: { form, limit: 24 } }, tags: ["medicines"], revalidate: 30 })]);
  if (!initial.items.length) notFound();
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tp("pharmacy"), href: `/${locale}/pharmacy` }, { label: t(`forms.${form}`) }];
  return (
    <>
      <JsonLd data={breadcrumbLd(crumbs, locale, `/pharmacy/category/${form}`)} />
      <PageHead crumbs={crumbs} title={t(`forms.${form}`)} />
      <Band>
        <IntlScope ns={["store"]}>
          <MedicineBrowser form={form} base={`/${locale}/pharmacy`} initial={initial} />
        </IntlScope>
      </Band>
    </>
  );
}
