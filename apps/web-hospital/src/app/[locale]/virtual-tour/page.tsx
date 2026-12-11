import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Band, PageHead } from "@/components/sections";
import { TourViewer } from "@/components/tour-viewer";
import { loadTour } from "@/lib/tour";

export const revalidate = 60;
type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const tour = await loadTour(locale);
  return { title: tour.title, description: tour.summary, alternates: { canonical: `/${locale}/virtual-tour`, languages: { te: "/te/virtual-tour", en: "/en/virtual-tour" } } };
}

export default async function VirtualTourPage({ params }: Params) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, tour] = await Promise.all([getTranslations("features"), getTranslations("common"), loadTour(locale)]);
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tour.title }]} title={tour.title} summary={tour.summary} />
      <Band>
        <TourViewer stops={tour.stops} locale={locale} labels={{ prev: t("tourPrev"), next: t("tourNext"), stop: t.raw("tourStop") as string, stops: t("tourStops"), soon: t("tourSoon"), view360: t("tour360") }} />
      </Band>
    </>
  );
}
