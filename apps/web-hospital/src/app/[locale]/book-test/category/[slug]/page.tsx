import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { breadcrumbLd } from "@/components/info";
import { JsonLd } from "@/components/json-ld";
import { Band, PageHead } from "@/components/sections";
import { TestRows } from "@/components/store/test-rows";
import { get } from "@/lib/api";
import { tx } from "@/lib/format";
import { pageMeta } from "@/lib/pages";
import type { LabCategory, LabTest } from "@/lib/store";

export const revalidate = 60;

async function load(slug: string) {
  const cat = (await get<{ items: LabCategory[] }>("/v1/public/lab-categories", { tags: ["labtests"] })).items.find((c) => c.slug === slug);
  if (!cat) notFound();
  const tests = (await get<{ items: LabTest[] }>("/v1/public/lab-tests", { params: { query: { category: slug } }, tags: ["labtests"] })).items;
  return { cat, tests };
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const [{ cat, tests }, t] = await Promise.all([load(slug), getTranslations({ locale, namespace: "store" })]);
  return pageMeta(locale, `/book-test/category/${slug}`, tx(cat, "name", locale), t("showing", { count: tests.length }));
}

export default async function TestCategory({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [{ cat, tests }, tc, tp, t] = await Promise.all([load(slug), getTranslations("common"), getTranslations("pages"), getTranslations("store")]);
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tp("bookTest"), href: `/${locale}/book-test` }, { label: tx(cat, "name", locale) }];
  return (
    <>
      <JsonLd data={breadcrumbLd(crumbs, locale, `/book-test/category/${slug}`)} />
      <PageHead crumbs={crumbs} title={tx(cat, "name", locale)} summary={t("showing", { count: tests.length })} />
      <Band>
        <TestRows tests={tests} locale={locale} />
      </Band>
    </>
  );
}
