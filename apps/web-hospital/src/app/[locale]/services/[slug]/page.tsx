import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BookButton, CallButton, WhatsAppButton } from "@/components/actions";
import { Band, Disclaimer, NextStep, PageHead, Panel, Photo, Updated } from "@/components/sections";
import { ApiNotFound, get } from "@/lib/api";
import { rupees, stamp, tel, tx, wa } from "@/lib/format";
import { contactOf } from "@/lib/site";
import type { Department, Doctor, Service } from "@/lib/types";

export const revalidate = 60;
type Detail = Service & { doctors: Doctor[]; labTests?: { id: string; slug: string; nameTe: string; nameEn: string }[] };

async function load(slug: string): Promise<Detail> {
  try {
    return await get<Detail>(`/v1/public/services/${slug}` as "/v1/public/services/{slug}", { tags: ["services", "doctors"] });
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const s = await load(slug);
  return { title: tx(s, "name", locale), description: tx(s, "summary", locale), alternates: { canonical: `/${locale}/services/${slug}`, languages: { te: `/te/services/${slug}`, en: `/en/services/${slug}` } } };
}

export default async function ServicePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, tc, ta, tn] = await Promise.all([getTranslations("services"), getTranslations("common"), getTranslations("actions"), getTranslations("nav")]);
  const s = await load(slug);
  const [{ contact }, departments, all] = await Promise.all([
    contactOf(locale),
    get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((r) => r.items),
    get<{ items: Service[] }>("/v1/public/services", { tags: ["services"] }).then((r) => r.items),
  ]);
  const dept = departments.find((d) => d.id === s.departmentId);
  const related = all.filter((x) => x.departmentId === s.departmentId && x.id !== s.id).slice(0, 6);
  const h = (p: string) => `/${locale}${p}`;
  const name = tx(s, "name", locale);
  const blocks: [string, string][] = (
    [
      [t("whoNeeds"), tx(s, "whoNeeds", locale)],
      [t("howDone"), tx(s, "howDone", locale)],
      [t("preparation"), tx(s, "preparation", locale)],
      [t("aftercare"), tx(s, "aftercare", locale)],
    ] as [string, string][]
  ).filter(([, v]) => v);

  return (
    <>
      <PageHead
        crumbs={[{ label: tc("breadcrumbHome"), href: h("") }, { label: tn("services"), href: h("/services") }, ...(dept ? [{ label: tx(dept, "name", locale), href: h(`/departments/${dept.slug}`) }] : []), { label: name }]}
        title={name}
        summary={tx(s, "summary", locale)}
      />
      <Band className="pt-8">
        <div className="two-col">
          <div className="space-y-5">
            <div className="relative aspect-[4/3] overflow-hidden rounded-panel bg-navy-hero">
              <Photo media={s.heroMedia ?? dept?.heroMedia} locale={locale} sizes="400px" priority className="absolute inset-0" />
            </div>
            <Panel className="space-y-4">
              <div>
                <p className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("price")}</p>
                <p className="mt-1 text-h2 font-bold text-navy">{s.priceMinPaise && s.priceMaxPaise ? t("priceRange", { min: rupees(s.priceMinPaise), max: rupees(s.priceMaxPaise) }) : "-"}</p>
                <p className="mt-1 text-small text-muted-foreground">{t("priceNote")}</p>
                <div className="mt-2">
                  <Updated label={tc("lastUpdated", { time: stamp(s.updatedAt, locale) })} />
                </div>
              </div>
              <dl className="divide-y divide-line border-t border-line">
                {tx(s, "stay", locale) ? (
                  <div className="py-3">
                    <dt className="text-small text-muted-foreground">{t("stay")}</dt>
                    <dd className="font-semibold">{tx(s, "stay", locale)}</dd>
                  </div>
                ) : null}
                {tx(s, "schemeCoverage", locale) ? (
                  <div className="py-3">
                    <dt className="text-small text-muted-foreground">{t("coverage")}</dt>
                    <dd className="font-semibold">{tx(s, "schemeCoverage", locale)}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="grid gap-3">
                <BookButton label={ta("book")} detail={{ departmentId: s.departmentId }} className="w-full" />
                <WhatsAppButton label={ta("requestEstimate")} href={wa(contact.whatsapp, `${ta("requestEstimate")}: ${s.nameEn}`)} className="w-full" />
              </div>
            </Panel>
          </div>
          <div className="min-w-0 space-y-8">
            {blocks.map(([title, text], i) => (
              <section key={title} aria-labelledby={`b-${i}`} className="border-t-2 border-navy pt-4">
                <h2 id={`b-${i}`} className="text-h3 font-bold">
                  <span className="mr-3 text-small font-semibold text-navy">0{i + 1}</span>
                  {title}
                </h2>
                <p className="mt-2 text-body leading-relaxed">{text}</p>
              </section>
            ))}
            {s.doctors?.length ? (
              <section aria-labelledby="h-docs">
                <h2 id="h-docs" className="text-h3 font-bold">
                  {t("doctors")}
                </h2>
                <ul className="mt-3" data-list="doctor-rows">
                  {s.doctors.map((d) => (
                    <li key={d.id} className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-4 border-b border-line py-3" data-row>
                      <Photo media={d.photoMedia} locale={locale} sizes="72px" className="size-[72px] rounded-full bg-soft" />
                      <div className="min-w-0">
                        <Link prefetch={false} href={h(`/doctors/${d.slug}`)} className="block truncate text-body font-semibold hover:text-navy hover:underline">
                          {tx(d, "name", locale)}
                        </Link>
                        <p className="truncate text-small text-muted-foreground">{tx(d, "designation", locale)}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {related.length ? (
              <section aria-labelledby="h-rel">
                <h2 id="h-rel" className="text-h3 font-bold">
                  {t("related")}
                </h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {related.map((r) => (
                    <li key={r.id}>
                      <Link prefetch={false} href={h(`/services/${r.slug}`)} className="inline-flex h-10 items-center rounded-full bg-soft px-4 text-small font-medium text-navy hover:bg-navy hover:text-white">
                        {tx(r, "name", locale)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      </Band>
      <NextStep title={tc("nextStep")}>
        <BookButton label={ta("book")} t="light" detail={{ departmentId: s.departmentId }} />
        <CallButton label={ta("call")} href={tel(contact.reception)} />
      </NextStep>
      <Disclaimer text={tc("disclaimer")} />
    </>
  );
}
