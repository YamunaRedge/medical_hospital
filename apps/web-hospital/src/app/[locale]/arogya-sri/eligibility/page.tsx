import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EligibilityChecker } from "@/components/client/info-tools";
import { InfoPage } from "@/components/info";
import { groupCrumb } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { Band, Panel } from "@/components/sections";
import { infoMeta, loadPage } from "@/lib/pages";

export const revalidate = 60;
const KEY = "hospital.arogyasri-check";
const PATH = "/arogya-sri/eligibility";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return infoMeta(KEY, (await params).locale, PATH);
}

export default async function EligibilityPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [page, crumb, tp] = await Promise.all([loadPage(KEY), groupCrumb(locale, "patientInfo"), getTranslations("pages")]);
  return (
    <InfoPage
      page={page}
      locale={locale}
      path={PATH}
      crumbs={[crumb, { label: tp("arogyasri"), href: `/${locale}/arogya-sri` }]}
      before={
        <Band>
          <Panel>
            <IntlScope ns={["check"]}>
              <EligibilityChecker />
            </IntlScope>
          </Panel>
        </Band>
      }
    />
  );
}
