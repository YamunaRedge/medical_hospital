import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckCircle2, ChevronRight, Phone } from "lucide-react";
import { DaySchedule, type Day } from "@/components/day-schedule";
import { BookButton, CallButton } from "@/components/actions";
import { FaqList } from "@/components/faq-list";
import { JsonLd } from "@/components/json-ld";
import { Band, Disclaimer, NextStep, Panel, Photo, Updated } from "@/components/sections";
import { ApiNotFound, get } from "@/lib/api";
import { doctorProfile, opdToday } from "@/lib/doctors";
import { day, istToday, istWeekday, lt, rupees, span, stamp, tel, tx } from "@/lib/format";
import { contactOf } from "@/lib/site";
import type { Department, Doctor, Faq, Package, Scheme, Service } from "@/lib/types";

export const revalidate = 60;
type Detail = Department & { doctors: Doctor[]; services: Service[]; faqs: Faq[] };

async function load(slug: string): Promise<Detail> {
  try {
    return await get<Detail>(`/v1/public/departments/${slug}` as "/v1/public/departments/{slug}", { tags: ["departments", "doctors", "services", "faqs"] });
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const d = await load(slug);
  return { title: tx(d, "name", locale), description: tx(d, "summary", locale), alternates: { canonical: `/${locale}/departments/${slug}`, languages: { te: `/te/departments/${slug}`, en: `/en/departments/${slug}` } } };
}

export default async function DepartmentPage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, tc, ta, tn] = await Promise.all([getTranslations("departments"), getTranslations("common"), getTranslations("actions"), getTranslations("nav")]);
  const d = await load(slug);
  const [{ contact }, opd, packages, schemes, profiles] = await Promise.all([
    contactOf(locale),
    opdToday(),
    get<{ items: Package[] }>("/v1/public/packages", { tags: ["packages"] }).then((r) => r.items),
    get<{ items: Scheme[] }>("/v1/public/schemes", { tags: ["schemes"] }).then((r) => r.items),
    Promise.all(d.doctors.map((x) => doctorProfile(x.slug).catch(() => null))),
  ]);
  const hod = d.doctors.find((x) => x.id === d.hodDoctorId);
  const todayHere = new Map(opd.filter((o) => o.department.id === d.id && !o.onLeave).map((o) => [o.doctor.id, o]));
  const wd = tc.raw("weekdays") as string[];
  // Phones: the next 7 days (IST) as a day picker; each day lists this department's doctors with time and room.
  const docs = profiles.filter((p): p is NonNullable<typeof p> => !!p);
  const today = istToday();
  const days: Day[] = Array.from({ length: 7 }, (_, o) => {
    const date = istToday(new Date(Date.now() + o * 86_400_000));
    const w = (istWeekday() + o) % 7;
    return {
      key: date,
      label: o === 0 ? tc("today") : o === 1 ? t("dayTomorrow") : wd[w]!,
      full: day(`${date}T06:30:00.000Z`, locale),
      rows: docs.map((p) => {
        const s = p.schedules.find((x) => x.weekday === w && x.departmentId === d.id);
        const onLeave = date === today ? !todayHere.has(p.id) : (p.upcomingLeave ?? []).some((l) => date >= l.startsAt.slice(0, 10) && date <= l.endsAt.slice(0, 10));
        return { id: p.id, name: tx(p, "name", locale), href: `/${locale}/doctors/${p.slug}`, available: !!s && !onLeave, time: s ? span(s.startMinute, s.endMinute, locale) : null, room: s ? `${s.room}, ${locale === "en" ? s.floorEn : s.floorTe}` : null };
      }),
    };
  });
  const h = (p: string) => `/${locale}${p}`;
  const name = tx(d, "name", locale);
  const sections = [
    ["overview", t("overview")],
    ["doctors", t("doctors")],
    ["timings", t("timings")],
    ["procedures", t("procedures")],
    ["faqs", tc("faqs")],
  ] as const;
  const jsonLd = [
    { "@context": "https://schema.org", "@type": "MedicalClinic", name: `${d.nameEn}, Narayana Hospital Nellore`, medicalSpecialty: d.nameEn, telephone: d.opdPhone ?? contact.reception, url: `/${locale}/departments/${slug}` },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: d.faqs.map((f) => ({ "@type": "Question", name: tx(f, "question", locale), acceptedAnswer: { "@type": "Answer", text: tx(f, "answer", locale) } })) },
  ];

  return (
    <>
      <JsonLd data={jsonLd} />
      {/* Hero: photo with the title overlaid, the one-line summary and the action. */}
      <section className="relative isolate overflow-hidden bg-navy-hero text-white">
        <Photo media={d.heroMedia} locale={locale} sizes="100vw" priority className="absolute inset-0 -z-10 opacity-55" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-navy-hero via-navy-hero/85 to-navy-hero/30" aria-hidden />
        <div className="page py-10 md:py-16">
          <nav aria-label="Breadcrumb" className="text-small text-white/75">
            <ol className="flex flex-wrap items-center gap-1">
              <li>
                <Link prefetch={false} href={h("")} className="hover:underline">
                  {tc("breadcrumbHome")}
                </Link>
              </li>
              <li className="flex items-center gap-1">
                <ChevronRight className="size-3.5" aria-hidden />
                <Link prefetch={false} href={h("/departments")} className="hover:underline">
                  {tn("departments")}
                </Link>
              </li>
              <li className="flex items-center gap-1">
                <ChevronRight className="size-3.5" aria-hidden />
                <span aria-current="page">{name}</span>
              </li>
            </ol>
          </nav>
          <h1 className="mt-4 text-[2.25rem] font-bold leading-tight md:text-display" data-align="h1">
            {name}
          </h1>
          <p className="mt-3 max-w-2xl text-body text-white/90 md:text-[1.25rem]">{tx(d, "summary", locale)}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <BookButton label={ta("book")} t="light" detail={{ departmentId: d.id }} />
            <CallButton label={d.opdPhone ?? contact.reception} href={tel(d.opdPhone ?? contact.reception)} />
          </div>
        </div>
      </section>

      {/* Sticky sub-navigation for this long page (10.1); the first link starts on the page edge. */}
      <nav aria-label={t("sections")} className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur">
        <ul className="page no-scrollbar flex gap-1 overflow-x-auto [&>li:first-child>a]:pl-0">
          {sections.map(([id, label]) => (
            <li key={id}>
              <a href={`#${id}`} className="inline-flex h-12 items-center whitespace-nowrap px-3 text-small font-semibold text-muted-foreground hover:text-navy">
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <Band id="overview" labelledBy="h-ov">
        <div className="two-col">
          <div className="space-y-5">
            {hod ? (
              <Panel className="flex items-center gap-4">
                <Photo media={hod.photoMedia} locale={locale} sizes="72px" className="size-[72px] shrink-0 rounded-full bg-soft" />
                <div className="min-w-0">
                  <p className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("hod")}</p>
                  <Link prefetch={false} href={h(`/doctors/${hod.slug}`)} className="block truncate text-body font-semibold hover:text-navy hover:underline">
                    {tx(hod, "name", locale)}
                  </Link>
                  <p className="truncate text-small text-muted-foreground">{tx(hod, "qualifications", locale)}</p>
                </div>
              </Panel>
            ) : null}
            <Panel>
              <dl className="divide-y divide-line">
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">{t("phone")}</dt>
                  <dd>
                    <a href={tel(d.opdPhone ?? contact.reception)} className="inline-flex items-center gap-1 font-semibold text-navy hover:underline">
                      <Phone className="size-4" aria-hidden />
                      {d.opdPhone ?? contact.reception}
                    </a>
                  </dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">{tn("doctors")}</dt>
                  <dd className="font-semibold">{d.doctors.length}</dd>
                </div>
                <div className="flex justify-between gap-4 py-2">
                  <dt className="text-muted-foreground">{tc("today")}</dt>
                  <dd data-dynamic className={`font-semibold ${todayHere.size ? "text-whatsapp" : "text-muted-foreground"}`}>{todayHere.size ? tc("doctorsCount", { count: todayHere.size }) : tc("notToday")}</dd>
                </div>
              </dl>
            </Panel>
          </div>
          <div className="min-w-0 space-y-8">
            <section aria-labelledby="h-ov">
              <h2 id="h-ov" className="text-h2 font-bold">
                {t("overview")}
              </h2>
              <p className="mt-3 text-body leading-relaxed">{tx(d, "overview", locale) || tx(d, "summary", locale)}</p>
            </section>
            {d.conditions?.length ? (
              <section aria-labelledby="h-cond">
                <h2 id="h-cond" className="text-h3 font-bold">
                  {t("conditions")}
                </h2>
                <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
                  {d.conditions.map((c) => (
                    <li key={c.en} className="flex min-h-12 items-center gap-3 border-b border-line text-body">
                      <CheckCircle2 className="size-5 shrink-0 text-navy" aria-hidden />
                      {lt(c, locale)}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {d.technology?.length ? (
              <section aria-labelledby="h-tech">
                <h2 id="h-tech" className="text-h3 font-bold">
                  {t("technology")}
                </h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {d.technology.map((x) => (
                    <li key={x.en} className="inline-flex h-10 items-center rounded-full bg-soft px-4 text-small font-medium text-navy">
                      {lt(x, locale)}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        </div>
      </Band>

      <Band id="doctors" labelledBy="h-docs">
        <h2 id="h-docs" className="text-h2 font-bold">
          {t("doctors")}
        </h2>
        <ul className="mt-6 grid gap-x-8 md:grid-cols-2" data-list="doctor-rows">
          {d.doctors.map((x) => {
            const o = todayHere.get(x.id);
            return (
              <li key={x.id} className="grid grid-cols-[72px_minmax(0,1fr)_96px] items-center gap-4 border-b border-line py-4" data-row>
                <Photo media={x.photoMedia} locale={locale} sizes="72px" className="size-[72px] rounded-full bg-white" />
                <div className="min-w-0">
                  <Link prefetch={false} href={h(`/doctors/${x.slug}`)} className="block truncate text-body font-semibold hover:text-navy hover:underline">
                    {tx(x, "name", locale)}
                  </Link>
                  <p className="truncate text-small text-muted-foreground">
                    {tx(x, "designation", locale)} · {rupees(x.consultationFeePaise)}
                  </p>
                  <p className={`text-small font-medium ${o ? "text-whatsapp" : "text-muted-foreground"}`}>{o ? `${tc("available")} · ${span(o.startMinute, o.endMinute, locale)}` : tc("notToday")}</p>
                </div>
                <BookButton label={ta("bookShort")} detail={{ doctorId: x.id, departmentId: d.id }} className="w-24 min-w-0" />
              </li>
            );
          })}
        </ul>
      </Band>

      <Band id="timings" labelledBy="h-time">
        <h2 id="h-time" className="text-h2 font-bold">
          {t("timings")}
        </h2>
        <div className="mt-6 hidden overflow-x-auto rounded-panel md:block bg-white ring-1 ring-line" tabIndex={0} role="region" aria-labelledby="h-time">
          <table className="w-full min-w-[640px] table-fixed text-body" data-list="timetable">
            <thead className="bg-soft/60 text-left text-small text-muted-foreground">
              <tr>
                <th scope="col" className="w-[38%] px-5 py-3 font-semibold">
                  {tn("doctors")}
                </th>
                {[1, 2, 3, 4, 5, 6, 0].map((w) => (
                  <th key={w} scope="col" className="px-2 py-3 text-center font-semibold">
                    {wd[w]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {profiles.filter((p) => !!p).map((p) => (
                <tr key={p!.id} className="border-t border-line">
                  <th scope="row" className="truncate px-5 py-3 text-left font-semibold">
                    {tx(p!, "name", locale)}
                  </th>
                  {[1, 2, 3, 4, 5, 6, 0].map((w) => {
                    const s = p!.schedules.find((x) => x.weekday === w && x.departmentId === d.id);
                    return (
                      <td key={w} className="px-2 py-3 text-center text-small">
                        {s ? <span className="font-medium text-navy">{span(s.startMinute, s.endMinute, "en").replace(/:00/g, "")}</span> : <span className="text-muted-foreground">-</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-6">
          <DaySchedule days={days} labels={{ pick: t("dayPick"), available: t("dayAvailable"), notToday: t("dayNotToday"), notThisDay: t("dayOff"), room: tc("room") }} />
        </div>
        <div className="mt-3">
          <Updated label={tc("lastUpdated", { time: stamp(d.updatedAt, locale) })} />
        </div>
      </Band>

      <Band id="procedures" tone="soft" labelledBy="h-proc">
        <h2 id="h-proc" className="text-h2 font-bold">
          {t("procedures")}
        </h2>
        <Panel className="mt-6 p-0 md:p-0">
          <ul data-list="service-rows">
            {d.services.map((s) => (
              <li key={s.id} className="border-b border-line last:border-0">
                <Link prefetch={false} href={h(`/services/${s.slug}`)} className="grid min-h-14 grid-cols-[minmax(0,1fr)_var(--width-price)_24px] items-center gap-4 px-6 py-3 hover:bg-soft" data-row>
                  <span className="min-w-0">
                    <span className="block truncate text-body font-semibold">{tx(s, "name", locale)}</span>
                    <span className="block truncate text-small text-muted-foreground">{tx(s, "summary", locale)}</span>
                  </span>
                  <span className="text-right text-small font-semibold text-navy">{s.priceMinPaise ? tc("from", { amount: rupees(s.priceMinPaise).slice(1) }) : ""}</span>
                  <ChevronRight className="size-4 text-navy" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="mt-10 grid gap-8 lg:grid-cols-2">
          <section aria-labelledby="h-pk">
            <h2 id="h-pk" className="text-h3 font-bold">
              {t("packages")}
            </h2>
            <ul className="mt-3 divide-y divide-line rounded-panel bg-white ring-1 ring-line">
              {packages.filter((p) => p.featured).slice(0, 3).map((p) => (
                <li key={p.id}>
                  <Link prefetch={false} href={h(`/packages/${p.slug}`)} className="grid min-h-14 grid-cols-[minmax(0,1fr)_var(--width-price)] items-center gap-4 px-5 py-3 hover:bg-soft">
                    <span className="truncate text-body font-medium">{tx(p, "name", locale)}</span>
                    <span className="text-right font-semibold text-navy">{rupees(p.pricePaise)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="h-sc">
            <h2 id="h-sc" className="text-h3 font-bold">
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
        </div>
      </Band>

      <Band id="faqs" labelledBy="h-faq">
        <h2 id="h-faq" className="text-h2 font-bold">
          {tc("faqs")}
        </h2>
        <Panel className="mt-6">
          <FaqList items={d.faqs.map((f) => ({ id: f.id, q: tx(f, "question", locale), a: tx(f, "answer", locale) }))} />
        </Panel>
      </Band>

      <NextStep title={tc("nextStep")}>
        <BookButton label={ta("book")} t="light" detail={{ departmentId: d.id }} />
        <CallButton label={ta("call")} href={tel(d.opdPhone ?? contact.reception)} />
      </NextStep>
      <Disclaimer text={tc("disclaimer")} />
    </>
  );
}
