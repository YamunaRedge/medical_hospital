import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CampRegister } from "@/components/client/forms";
import { breadcrumbLd } from "@/components/info";
import { groupCrumb } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { JsonLd } from "@/components/json-ld";
import { Band, PageHead, Panel } from "@/components/sections";
import { ApiNotFound, get } from "@/lib/api";
import { day, span, tx } from "@/lib/format";
import type { CampRow } from "@/lib/jobs";
import { pageMeta } from "@/lib/pages";

export const revalidate = 60;

async function load(slug: string) {
  try {
    return await get<CampRow>(`/v1/public/camps/${slug}` as "/v1/public/camps/{slug}", { tags: ["camps"], revalidate: 30 });
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

const istMinute = (iso: string) => {
  const d = new Date(Date.parse(iso) + 5.5 * 3600_000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const c = await load(slug);
  return pageMeta(locale, `/camps/${slug}`, tx(c, "title", locale), `${day(c.startsAt, locale)} · ${tx(c, "venue", locale)}, ${tx(c, "town", locale)}`);
}

export default async function CampPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [c, t, tc, tp, crumb] = await Promise.all([load(slug), getTranslations("camps"), getTranslations("common"), getTranslations("pages"), groupCrumb(locale, "patientInfo")]);
  const crumbs = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, crumb, { label: tp("camps"), href: `/${locale}/camps` }, { label: tx(c, "title", locale) }];
  const left = c.capacity === null ? null : Math.max(0, c.capacity - (c.registered ?? 0));
  const event = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: c.titleEn,
    startDate: c.startsAt,
    endDate: c.endsAt,
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    isAccessibleForFree: true,
    location: { "@type": "Place", name: c.venueEn, address: { "@type": "PostalAddress", addressLocality: c.townEn, addressRegion: "Andhra Pradesh", addressCountry: "IN" } },
    organizer: { "@type": "Hospital", name: "Narayana Hospital, Nellore" },
  };
  return (
    <>
      <JsonLd data={[breadcrumbLd(crumbs, locale, `/camps/${slug}`), event]} />
      <PageHead crumbs={crumbs} title={tx(c, "title", locale)} summary={tx(c, "description", locale)} />
      <Band>
        <div className="two-col">
          <Panel className="self-start">
            <dl className="divide-y divide-line">
              <div className="py-3">
                <dt className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("when")}</dt>
                <dd className="mt-1 text-body font-semibold text-ink">
                  {day(c.startsAt, locale)} · {span(istMinute(c.startsAt), istMinute(c.endsAt), locale)}
                </dd>
              </div>
              <div className="py-3">
                <dt className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("where")}</dt>
                <dd className="mt-1 text-body font-semibold text-ink">
                  {tx(c, "venue", locale)}, {tx(c, "town", locale)}
                </dd>
              </div>
              {left !== null ? (
                <div className="py-3">
                  <dd data-dynamic className={`text-body font-semibold ${left ? "text-whatsapp" : "text-red"}`}>
                    {left ? t("seatsLeft", { count: left }) : t("full")}
                  </dd>
                </div>
              ) : null}
            </dl>
          </Panel>
          <Panel className="min-w-0">
            <IntlScope ns={["camps", "forms"]}>
              <CampRegister slug={slug} disabled={c.ended ? t("over") : c.full ? t("fullMsg") : undefined} />
            </IntlScope>
          </Panel>
        </div>
      </Band>
    </>
  );
}
