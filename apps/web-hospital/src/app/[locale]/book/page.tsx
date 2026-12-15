import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CallButton } from "@/components/actions";
import { BookPageClient } from "@/components/booking/book-page-client";
import { IntlScope } from "@/components/intl-scope";
import { Band, PageHead, Panel } from "@/components/sections";
import { tel } from "@/lib/format";
import { optionalPublicUrl } from "@/lib/deployment-urls";
import { contactOf } from "@/lib/site";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "book" });
  return { title: t("title"), description: t("summary"), alternates: { canonical: `/${locale}/book`, languages: { te: "/te/book", en: "/en/book" } } };
}

export default async function Book({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ department?: string; doctor?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const q = await searchParams;
  const [t, tc, ta] = await Promise.all([getTranslations("book"), getTranslations("common"), getTranslations("actions")]);
  const { contact } = await contactOf(locale);
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: t("title") }]} title={t("title")} summary={t("summary")} />
      <Band className="pt-8">
        <div className="two-col">
          <Panel className="space-y-4 self-start">
            <p className="text-body">{t("help")}</p>
            <CallButton label={contact.reception} href={tel(contact.reception)} t="primary" className="w-full" />
            <p className="text-small text-muted-foreground">{ta("needHelp")}</p>
          </Panel>
          <Panel className="min-w-0">
            <IntlScope ns={["book", "booking", "common"]}><BookPageClient initial={{ departmentId: q.department, doctorId: q.doctor }} portalHref={optionalPublicUrl(process.env.PUBLIC_PATIENT_PORTAL_URL, "PUBLIC_PATIENT_PORTAL_URL", "http://localhost:3101")} /></IntlScope>
          </Panel>
        </div>
      </Band>
    </>
  );
}
