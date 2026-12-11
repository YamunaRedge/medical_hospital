import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AlertTriangle } from "lucide-react";
import { AmbulanceForm } from "@/components/ambulance-form";
import { CallButton } from "@/components/actions";
import { IntlScope } from "@/components/intl-scope";
import { Band, PageHead, Panel } from "@/components/sections";
import { tel } from "@/lib/format";
import { contactOf } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "ambulance" });
  return { title: t("title"), description: t("summary"), alternates: { canonical: `/${locale}/ambulance`, languages: { te: "/te/ambulance", en: "/en/ambulance" } } };
}

export default async function AmbulancePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, tn, te] = await Promise.all([getTranslations("ambulance"), getTranslations("common"), getTranslations("nav"), getTranslations("emergency")]);
  const { contact } = await contactOf(locale);
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tn("ambulanceRequest") }]} title={t("title")} summary={t("summary")} />
      <Band className="pt-8">
        <div className="two-col">
          <Panel className="space-y-4 self-start border-l-4 border-red">
            <p className="flex items-start gap-2 text-body font-semibold text-red">
              <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
              {t("urgent")}
            </p>
            <CallButton label={te("callNow")} href="tel:108" t="danger" className="w-full" />
            <CallButton label={`${tn("ambulanceRequest")}: ${contact.ambulance}`} href={tel(contact.ambulance)} t="primary" className="w-full min-w-0 whitespace-normal" />
          </Panel>
          <Panel className="min-w-0">
            <IntlScope ns={["ambulance", "booking", "common"]}><AmbulanceForm /></IntlScope>
          </Panel>
        </div>
      </Band>
    </>
  );
}
