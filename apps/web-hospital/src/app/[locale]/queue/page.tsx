import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { QueueLive } from "@/components/queue-live";
import { IntlScope } from "@/components/intl-scope";
import { Band, PageHead } from "@/components/sections";
import { get } from "@/lib/api";
import { tx } from "@/lib/format";
import type { Department } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "queue" });
  return { title: t("title"), description: t("summary"), alternates: { canonical: `/${locale}/queue`, languages: { te: "/te/queue", en: "/en/queue" } } };
}

export default async function Queue({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ department?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { department } = await searchParams;
  const [t, tc, tn] = await Promise.all([getTranslations("queue"), getTranslations("common"), getTranslations("nav")]);
  const depts = await get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((r) => r.items);
  const initial = depts.find((d) => d.slug === department)?.id;
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tn("queue") }]} title={t("title")} summary={t("summary")} />
      <Band className="pt-8">
        <IntlScope ns={["queue"]}><QueueLive departments={depts.map((d) => ({ id: d.id, name: tx(d, "name", locale) }))} initial={initial} /></IntlScope>
      </Band>
    </>
  );
}
