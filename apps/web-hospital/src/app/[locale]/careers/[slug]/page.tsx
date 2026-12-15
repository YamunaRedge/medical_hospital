import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { JobApply } from "@/components/client/job-apply";
import { breadcrumbLd } from "@/components/info";
import { IntlScope } from "@/components/intl-scope";
import { JsonLd } from "@/components/json-ld";
import { Band, PageHead, Panel } from "@/components/sections";
import { ApiNotFound, get } from "@/lib/api";
import { day, tx } from "@/lib/format";
import type { Job } from "@/lib/jobs";
import { pageMeta } from "@/lib/pages";
import { CAREERS_LIVE } from "@/lib/routes";
import { hospitalSiteUrl } from "@/lib/deployment-urls";

export const revalidate = 60;
const SITE = hospitalSiteUrl();

async function load(slug: string) {
  if (!CAREERS_LIVE) notFound();
  try {
    return await get<Job>(`/v1/public/jobs/${slug}` as "/v1/public/jobs/{slug}", { tags: ["jobs"] });
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const j = await load(slug);
  return pageMeta(locale, `/careers/${slug}`, tx(j, "title", locale), `${tx(j, "department", locale)} · ${tx(j, "location", locale)}`);
}

export default async function JobPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, tc, tp, tg, j] = await Promise.all([getTranslations("careers"), getTranslations("common"), getTranslations("pages"), getTranslations("groups"), load(slug)]);
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, { label: tg("about") }, { label: tp("careers"), href: `/${locale}/careers` }, { label: tx(j, "title", locale) }];
  const posting = {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: j.titleEn,
    description: j.descriptionEn,
    employmentType: j.employmentType.toUpperCase(),
    datePosted: new Date().toISOString().slice(0, 10),
    ...(j.closesAt ? { validThrough: j.closesAt } : {}),
    hiringOrganization: { "@type": "Hospital", name: "Narayana Hospital, Nellore", sameAs: SITE },
    jobLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: j.locationEn, addressRegion: "Andhra Pradesh", addressCountry: "IN" } },
  };
  return (
    <>
      <JsonLd data={[breadcrumbLd(crumbs, locale, `/careers/${slug}`), posting]} />
      <PageHead crumbs={crumbs} title={tx(j, "title", locale)} summary={`${tx(j, "department", locale)} · ${tx(j, "location", locale)} · ${t(`type.${j.employmentType}`)}`} />
      <Band>
        <div className="two-col">
          <Panel className="space-y-4 self-start">
            <dl className="divide-y divide-line">
              <div className="flex justify-between gap-4 py-2">
                <dt className="text-muted-foreground">{t("openings", { count: j.openings })}</dt>
              </div>
              {j.closesAt ? (
                <div className="flex justify-between gap-4 py-2">
                  <dt className="font-semibold text-ink">{t("closes", { date: day(j.closesAt, locale) })}</dt>
                </div>
              ) : null}
            </dl>
            <section aria-labelledby="h-about">
              <h2 id="h-about" className="text-h3 font-bold">
                {t("about")}
              </h2>
              <p className="mt-2 text-body">{tx(j, "description", locale)}</p>
            </section>
            {tx(j, "requirements", locale) ? (
              <section aria-labelledby="h-req">
                <h2 id="h-req" className="text-h3 font-bold">
                  {t("requirements")}
                </h2>
                <p className="mt-2 whitespace-pre-line text-body">{tx(j, "requirements", locale)}</p>
              </section>
            ) : null}
          </Panel>
          <Panel className="min-w-0">
            <IntlScope ns={["careers", "forms", "signin"]}>
              <JobApply slug={slug} open={j.open !== false} />
            </IntlScope>
          </Panel>
        </div>
      </Band>
    </>
  );
}
