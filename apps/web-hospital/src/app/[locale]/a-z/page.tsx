import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AzIndex, type AzTab } from "@/components/az-index";
import { Band, PageHead } from "@/components/sections";
import { loadAz } from "@/lib/az";

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ tab?: string; letter?: string; q?: string }> };
const TABS: AzTab[] = ["departments", "diseases", "treatments"];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "features" });
  return { title: `${t("azTitleA")} ${t("azTitleB")}`, description: t("azLead"), alternates: { canonical: `/${locale}/a-z`, languages: { te: "/te/a-z", en: "/en/a-z" } } };
}

/** /a-z?tab=diseases&letter=A&q=... (the home page's letters and search link here). */
export default async function AzPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const [t, tc, data] = await Promise.all([getTranslations("features"), getTranslations("common"), loadAz(locale)]);
  const tab = TABS.includes(sp.tab as AzTab) ? (sp.tab as AzTab) : "departments";
  const letter = /^[A-Za-z]$/.test(sp.letter ?? "") ? sp.letter!.toUpperCase() : null;
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: `${t("azTitleA")} ${t("azTitleB")}` }]} title={`${t("azTitleA")} ${t("azTitleB")}`} summary={t("azLead")} />
      <Band>
        <AzIndex
          data={data}
          initial={{ tab, letter, q: (sp.q ?? "").slice(0, 80) }}
          labels={{ tabs: { departments: t("azDepartments"), diseases: t("azDiseases"), treatments: t("azTreatments") }, tabsLabel: t("azTabs"), letters: t("azLetters"), all: t("azAll"), search: t("azSearch"), none: t("azNone"), count: t.raw("azCount") as string }}
        />
      </Band>
    </>
  );
}
