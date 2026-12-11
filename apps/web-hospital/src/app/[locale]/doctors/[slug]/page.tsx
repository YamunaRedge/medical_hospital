import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { FaqList } from "@/components/faq-list";
import { JsonLd } from "@/components/json-ld";
import { BookButton, CallButton } from "@/components/actions";
import { Band, Disclaimer, PageHead, Panel, Photo, Updated } from "@/components/sections";
import { ShareButton } from "@/components/share-button";
import { ApiNotFound, get } from "@/lib/api";
import { doctorProfile, listDoctors, opdToday } from "@/lib/doctors";
import { day, istWeekday, lt, rupees, span, stamp, tel, tx } from "@/lib/format";
import { contactOf } from "@/lib/site";
import type { Department, DoctorProfile, Faq, Scheme } from "@/lib/types";

export const revalidate = 60;

async function load(slug: string): Promise<DoctorProfile> {
  try {
    return await doctorProfile(slug);
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const d = await load(slug);
  return {
    title: tx(d, "name", locale),
    description: `${tx(d, "designation", locale)}, ${d.departments.map((x) => tx(x, "name", locale)).join(", ")}`,
    alternates: { canonical: `/${locale}/doctors/${slug}`, languages: { te: `/te/doctors/${slug}`, en: `/en/doctors/${slug}` } },
    openGraph: d.photoMedia ? { images: [d.photoMedia.url] } : undefined,
  };
}

export default async function DoctorPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, tc, ta, tn, td] = await Promise.all([getTranslations("profile"), getTranslations("common"), getTranslations("actions"), getTranslations("nav"), getTranslations("doctors")]);
  const d = await load(slug);
  const dep = d.departments.find((x) => x.primary) ?? d.departments[0];
  const [{ contact }, opd, all, schemes, deptDetail] = await Promise.all([
    contactOf(locale),
    opdToday(),
    listDoctors(),
    get<{ items: Scheme[] }>("/v1/public/schemes", { tags: ["schemes"] }).then((r) => r.items),
    dep ? get<Department & { faqs: Faq[] }>(`/v1/public/departments/${dep.slug}` as "/v1/public/departments/{slug}", { tags: ["departments"] }) : null,
  ]);
  const today = opd.find((o) => o.doctor.id === d.id && !o.onLeave);
  const nowMin = (() => {
    const n = new Date(Date.now() + 5.5 * 3600_000);
    return n.getUTCHours() * 60 + n.getUTCMinutes();
  })();
  const inNow = today && nowMin >= today.startMinute && nowMin < today.endMinute;
  const wd = tc.raw("weekdays") as string[];
  const langs = td.raw("langs") as Record<string, string>;
  const related = all.filter((x) => x.id !== d.id && dep && x.departments.some((y) => y.id === dep.id)).slice(0, 4);
  const h = (p: string) => `/${locale}${p}`;
  const name = tx(d, "name", locale);
  const days = [1, 2, 3, 4, 5, 6, 0];
  const byDay = new Map(days.map((w) => [w, d.schedules.filter((s) => s.weekday === w)]));
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Physician",
    name: d.nameEn,
    medicalSpecialty: d.departments.map((x) => x.nameEn),
    image: d.photoMedia?.url,
    worksFor: { "@type": "Hospital", name: "Narayana Hospital, Nellore" },
    url: `/${locale}/doctors/${slug}`,
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: h("") }, { label: tn("doctors"), href: h("/doctors") }, { label: name }]} title={name} summary={`${tx(d, "designation", locale)} · ${dep ? tx(dep, "name", locale) : ""}`} />

      <Band className="pt-8">
        <div className="two-col">
          {/* Left: portrait and the facts that matter, large and near the top (10.2 #5). */}
          <div className="space-y-5">
            <div className="relative aspect-[4/5] overflow-hidden rounded-panel bg-soft">
              <Photo media={d.photoMedia} locale={locale} sizes="400px" priority className="absolute inset-0" />
            </div>
            <Panel className="space-y-4">
              <p className={`flex items-center gap-2 text-body font-semibold ${today ? "text-whatsapp" : "text-muted-foreground"}`} role="status" data-dynamic>
                <span className={`size-3 rounded-full ${inNow ? "bg-whatsapp" : today ? "bg-sky" : "bg-line"}`} aria-hidden />
                {inNow ? t("inOpdNow") : today ? t("inOpdToday", { time: span(today.startMinute, today.endMinute, locale) }) : t("notInOpd")}
              </p>
              {today ? (
                <p className="text-body">
                  {tc("room")}: <strong>{today.room}</strong>, {locale === "en" ? today.floorEn : today.floorTe}
                </p>
              ) : null}
              <dl className="divide-y divide-line">
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">{tc("fee")}</dt>
                  <dd className="text-h3 font-bold text-navy">{rupees(d.consultationFeePaise)}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">{t("experience")}</dt>
                  <dd className="font-semibold">{tc("years", { count: d.experienceYears })}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">{t("qualifications")}</dt>
                  <dd className="text-right font-semibold">{tx(d, "qualifications", locale)}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">{t("languages")}</dt>
                  <dd className="text-right font-semibold">{d.languages.map((l) => langs[l] ?? l).join(", ")}</dd>
                </div>
                {d.registrationNo ? (
                  <div className="flex justify-between gap-4 py-2">
                    <dt className="text-muted-foreground">{t("registration")}</dt>
                    <dd className="text-right text-small">
                      {d.registrationNo}
                      <br />
                      <span className="text-muted-foreground">{tx(d, "registrationCouncil", locale)}</span>
                    </dd>
                  </div>
                ) : null}
              </dl>
              <Updated label={tc("lastUpdated", { time: stamp(d.updatedAt, locale) })} />
              <div className="grid gap-3">
                <BookButton label={ta("book")} detail={{ doctorId: d.id, departmentId: dep?.id }} className="w-full" />
                <div className="grid grid-cols-2 gap-3">
                  <CallButton label={ta("call")} href={tel(contact.reception)} t="primary" className="min-w-0 border border-navy bg-white text-navy hover:bg-soft" />
                  <ShareButton label={ta("share")} title={t("shareText", { name })} copied={locale === "en" ? "Link copied" : "లింక్ కాపీ అయింది"} className="min-w-0" />
                </div>
              </div>
            </Panel>
          </div>

          {/* Right: timetable, about, expertise, education, schemes. */}
          <div className="min-w-0 space-y-8">
            {d.upcomingLeave?.length ? (
              <p className="rounded-base border border-red/30 bg-red/5 px-4 py-3 text-body text-red" role="note">
                {d.upcomingLeave.map((l) => t("leave", { from: day(l.startsAt, locale), to: day(l.endsAt, locale) })).join(" · ")}
              </p>
            ) : null}
            <section aria-labelledby="h-tt">
              <h2 id="h-tt" className="text-h2 font-bold">
                {t("timetable")}
              </h2>
              <div className="mt-4 overflow-hidden rounded-panel bg-white ring-1 ring-line">
                <table className="w-full table-fixed text-body" data-list="timetable">
                  <thead className="bg-soft/60 text-left text-small text-muted-foreground">
                    <tr>
                      <th scope="col" className="w-24 px-5 py-3 font-semibold">
                        {t("day")}
                      </th>
                      <th scope="col" className="px-5 py-3 font-semibold">
                        {t("time")}
                      </th>
                      <th scope="col" className="hidden w-72 px-5 py-3 font-semibold sm:table-cell">
                        {tc("room")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {days.map((w) => {
                      const ss = byDay.get(w) ?? [];
                      return (
                        <tr key={w} className={`border-t border-line ${w === istWeekday() ? "bg-soft/50 font-semibold" : ""}`}>
                          <th scope="row" className="px-5 py-3 text-left font-semibold">
                            {wd[w]}
                          </th>
                          <td className="px-5 py-3">{ss.length ? ss.map((s) => span(s.startMinute, s.endMinute, locale)).join(", ") : <span className="text-muted-foreground">{t("noOpd")}</span>}</td>
                          <td className="hidden px-5 py-3 sm:table-cell">{ss[0] ? `${ss[0].room}, ${locale === "en" ? ss[0].floorEn : ss[0].floorTe}` : ""}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            {tx(d, "about", locale) ? (
              <section aria-labelledby="h-about">
                <h2 id="h-about" className="text-h2 font-bold">
                  {t("about")}
                </h2>
                <p className="mt-3 text-body leading-relaxed">{tx(d, "about", locale)}</p>
              </section>
            ) : null}

            <div className="grid gap-6 md:grid-cols-2">
              {[
                ["h-exp", t("expertise"), d.expertise],
                ["h-proc", t("procedures"), d.procedures],
              ].map(([id, title, items]) =>
                (items as DoctorProfile["expertise"])?.length ? (
                  <section key={id as string} aria-labelledby={id as string} className="border-t-2 border-navy pt-4">
                    <h2 id={id as string} className="text-h3 font-bold">
                      {title as string}
                    </h2>
                    <ul className="mt-3 space-y-2">
                      {(items as { te: string; en: string }[]).map((x) => (
                        <li key={x.en} className="flex gap-2 text-body">
                          <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-navy" aria-hidden />
                          {lt(x, locale)}
                        </li>
                      ))}
                    </ul>
                  </section>
                ) : null,
              )}
            </div>

            {d.education?.length ? (
              <section aria-labelledby="h-edu">
                <h2 id="h-edu" className="text-h3 font-bold">
                  {t("education")}
                </h2>
                <ol className="mt-3 divide-y divide-line rounded-panel bg-white ring-1 ring-line">
                  {d.education.map((e) => (
                    <li key={e.en} className="grid grid-cols-[64px_minmax(0,1fr)] gap-4 px-5 py-3 text-body">
                      <span className="font-semibold text-navy">{e.year}</span>
                      <span>{lt(e, locale)}</span>
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}

            <section aria-labelledby="h-sch">
              <h2 id="h-sch" className="text-h3 font-bold">
                {t("schemes")}
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {schemes.slice(0, 8).map((s) => (
                  <li key={s.id} className="inline-flex h-10 items-center rounded-full border border-line bg-white px-4 text-small text-navy">
                    {tx(s, "name", locale)}
                  </li>
                ))}
              </ul>
            </section>

            {d.services?.length ? (
              <section aria-labelledby="h-svc">
                <h2 id="h-svc" className="text-h3 font-bold">
                  {tn("services")}
                </h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {d.services.map((s) => (
                    <li key={s.id}>
                      <Link prefetch={false} href={h(`/services/${s.slug}`)} className="inline-flex h-10 items-center rounded-full bg-soft px-4 text-small font-medium text-navy hover:bg-navy hover:text-white">
                        {tx(s, "name", locale)}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      </Band>

      {related.length ? (
        <Band tone="soft" labelledBy="h-rel">
          <h2 id="h-rel" className="text-h2 font-bold">
            {t("related")}
          </h2>
          <ul className="mt-6 grid gap-x-8 md:grid-cols-2" data-list="doctor-rows">
            {related.map((r) => (
              <li key={r.id} className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-4 border-b border-line py-4" data-row>
                <Photo media={r.photoMedia} locale={locale} sizes="72px" className="size-[72px] rounded-full bg-white" />
                <div className="min-w-0">
                  <Link prefetch={false} href={h(`/doctors/${r.slug}`)} className="block truncate text-body font-semibold hover:text-navy hover:underline">
                    {tx(r, "name", locale)}
                  </Link>
                  <p className="truncate text-small text-muted-foreground">
                    {tx(r, "designation", locale)} · {tc("years", { count: r.experienceYears })}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </Band>
      ) : null}

      {deptDetail?.faqs?.length ? (
        <Band labelledBy="h-faq">
          <h2 id="h-faq" className="text-h2 font-bold">
            {tc("faqs")}
          </h2>
          <Panel className="mt-6">
            <FaqList items={deptDetail.faqs.slice(0, 5).map((f) => ({ id: f.id, q: tx(f, "question", locale), a: tx(f, "answer", locale) }))} />
          </Panel>
        </Band>
      ) : null}
      <Disclaimer text={tc("disclaimer")} />
    </>
  );
}
