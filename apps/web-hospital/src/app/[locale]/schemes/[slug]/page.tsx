import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CallButton } from "@/components/actions";
import { breadcrumbLd, TextSections } from "@/components/info";
import { groupCrumb } from "@/components/info-route";
import { JsonLd } from "@/components/json-ld";
import { NextStep, PageHead } from "@/components/sections";
import { get } from "@/lib/api";
import { tel, tx } from "@/lib/format";
import { loadPage, pageMeta } from "@/lib/pages";
import { contactOf } from "@/lib/site";
import type { Scheme } from "@/lib/types";

export const revalidate = 60;

async function load(slug: string) {
  const s = (await get<{ items: Scheme[] }>("/v1/public/schemes", { tags: ["schemes"] })).items.find((x) => x.slug === slug);
  if (!s) notFound();
  return s;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const s = await load(slug);
  return pageMeta(locale, `/schemes/${slug}`, tx(s, "name", locale), tx(s, "summary", locale));
}

/** One scheme: its name, summary and help desk, then the common "how to use / documents" text. */
export default async function SchemePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  if (slug === "dr-ysr-aarogyasri") redirect(`/${locale}/arogya-sri`);
  const [s, page, crumb, tc, tp, ti, ta, { contact }] = await Promise.all([load(slug), loadPage("hospital.schemes"), groupCrumb(locale, "patientInfo"), getTranslations("common"), getTranslations("pages"), getTranslations("info"), getTranslations("actions"), contactOf(locale)]);
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, crumb, { label: tp("schemes"), href: `/${locale}/schemes` }, { label: tx(s, "name", locale) }];
  const phone = s.helpdeskPhone ?? contact.reception;
  return (
    <>
      <JsonLd data={breadcrumbLd(crumbs, locale, `/schemes/${slug}`)} />
      <PageHead crumbs={crumbs} title={tx(s, "name", locale)} summary={tx(s, "summary", locale)}>
        <CallButton label={ti("call", { phone })} href={tel(phone)} t="primary" />
      </PageHead>
      <TextSections page={page} locale={locale} />
      <NextStep title={tc("nextStep")}>
        <CallButton label={ta("call")} href={tel(phone)} t="light" />
      </NextStep>
    </>
  );
}
