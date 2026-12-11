import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReportsTool } from "@/components/client/reports-tool";
import { IntlScope } from "@/components/intl-scope";
import { Band, PageHead } from "@/components/sections";

type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "features" });
  return { title: `${t("reportsTitleA")} ${t("reportsTitleB")}`, description: t("reportsLead"), alternates: { canonical: `/${locale}/reports`, languages: { te: "/te/reports", en: "/en/reports" } } };
}

/** Report download: mobile number, sign-in code, then the patient's own reports (API scopes them to the account). */
export default async function ReportsPage({ params }: Params) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, tn] = await Promise.all([getTranslations("features"), getTranslations("common"), getTranslations("nav")]);
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tn("labReports") }]} title={`${t("reportsTitleA")} ${t("reportsTitleB")}`} summary={t("reportsLead")} />
      <Band>
        <div className="max-w-4xl">
          <IntlScope ns={["signin", "features"]}>
            <ReportsTool />
          </IntlScope>
        </div>
      </Band>
    </>
  );
}
