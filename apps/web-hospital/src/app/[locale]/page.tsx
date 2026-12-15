import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Activity, Ambulance, Building2, Clock3, Smartphone, ArrowRight, Award, Briefcase, CalendarClock, CheckCircle2, ChevronRight, CreditCard, FileText, FlaskConical, GraduationCap, IndianRupee, Landmark, HeartPulse, Languages, MapPin, Phone, Play, Search, ShieldCheck, Siren, Stethoscope, Users } from "lucide-react";
import { FaqList } from "@/components/faq-list";
import { HeroSearch, HeroSlides } from "@/components/hero-slides";
import { HodCarousel } from "@/components/hod-carousel";
import { PatientsSpeak, type Story } from "@/components/patients-speak";
import { CallbackCard } from "@/components/client/callback-card";
import { DoctorFinder } from "@/components/doctor-finder";
import { OpenBadge } from "@/components/open-status";
import { OpdNow } from "@/components/opd-now";
import { BookButton, CallButton, DirectionsButton } from "@/components/actions";
import { Band, Panel, Photo, SectionHead } from "@/components/sections";
import { ServicesPanel } from "@/components/services-panel";
import { get } from "@/lib/api";
import { callbackText } from "@/lib/callback-text";
import { loadTour } from "@/lib/tour";
import { loadWhy } from "@/lib/why";
import { optionalPublicUrl } from "@/lib/deployment-urls";
import { day, lt, rupees, span, tel, tx } from "@/lib/format";
import { contactOf } from "@/lib/site";
import type { Camp, Department, Doctor, Faq, Insurer, Media, OpdRow, Package, Scheme, Service } from "@/lib/types";

export const revalidate = 60;
// One segment of the hero action bar: same height, label left, arrow right.
const heroAction = "flex h-auto min-h-12 w-full min-w-0 items-center justify-between gap-2 rounded-none bg-white/90 px-4 py-2 text-left text-small font-semibold leading-tight text-navy transition-colors hover:bg-white sm:h-12 sm:whitespace-nowrap sm:py-0 md:px-5 md:text-[0.9375rem]";
// Icons for the "Why Narayana" reasons, in order (24 hours, one campus, Telugu, cashless, less waiting, college).
const WHY_ICONS = [Clock3, Building2, Languages, ShieldCheck, Smartphone, Stethoscope];
const PATIENT_PORTAL = optionalPublicUrl(process.env.PUBLIC_PATIENT_PORTAL_URL, "PUBLIC_PATIENT_PORTAL_URL", "http://localhost:3101");
const COLLEGE = optionalPublicUrl(process.env.PUBLIC_COLLEGE_URL, "PUBLIC_COLLEGE_URL", "http://localhost:3001");

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, ta, tc, tn, tf] = await Promise.all([getTranslations("home"), getTranslations("actions"), getTranslations("common"), getTranslations("nav"), getTranslations("features")]);
  const [tour, why, cbText] = await Promise.all([
    loadTour(locale).catch(() => ({ title: "", summary: "", stops: [] })),
    loadWhy(locale),
    callbackText(locale),
  ]);
  const [{ contact, settings }, opd, departments, doctors, services, packages, schemes, insurers, camps, faqs, gallery, testCount, heroItems, emergencyItems, stories, mainbarBanners] = await Promise.all([
    contactOf(locale),
    get<{ items: OpdRow[] }>("/v1/public/opd/today", { tags: ["doctors"], revalidate: 60 }).then((r) => r.items),
    get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((r) => r.items),
    get<{ items: Doctor[] }>("/v1/public/doctors", { tags: ["doctors"] }).then((r) => r.items),
    get<{ items: Service[] }>("/v1/public/services", { tags: ["services"] }).then((r) => r.items),
    get<{ items: Package[] }>("/v1/public/packages", { tags: ["packages"] }).then((r) => r.items),
    get<{ items: Scheme[] }>("/v1/public/schemes", { tags: ["schemes"] }).then((r) => r.items),
    get<{ items: Insurer[] }>("/v1/public/insurers", { tags: ["insurers"] }).then((r) => r.items),
    get<{ items: Camp[] }>("/v1/public/camps", { tags: ["camps"] }).then((r) => r.items),
    get<{ items: Faq[] }>("/v1/public/faqs", { tags: ["faqs"] }).then((r) => r.items),
    get<{ items: { media: Media | null; site: string }[] }>("/v1/public/gallery", { tags: ["gallery"] }).then((r) => r.items),
    get<{ items: unknown[] }>("/v1/public/lab-tests", { tags: ["lab-tests"] }).then((r) => r.items.length),
    get<{ items: { media: Media | null }[] }>("/v1/public/gallery", { params: { query: { site: "hospital", category: "hero" } }, tags: ["gallery"] }).then((r) => r.items),
    get<{ items: { media: Media | null }[] }>("/v1/public/gallery", { params: { query: { site: "hospital", category: "emergency" } }, tags: ["gallery"] }).then((r) => r.items),
    get<{ items: Story[] }>("/v1/public/testimonials", { tags: ["testimonials"] }).then((r) => r.items),
    get<{ items: { media: Media | null }[]; carousel: { intervalMs?: number; transitionMs?: number; autoplay?: boolean } }>("/v1/public/banners", { params: { query: { placement: "mainbar" } }, tags: ["banners"], revalidate: 5 }),
  ]);
  const h = (p: string) => `/${locale}${p}`;
  const inOpd = opd.filter((o) => !o.onLeave);
  const openDepts = new Set(inOpd.map((o) => o.department.id));
  const hero = gallery.find((g) => g.media?.url.endsWith(".webp"))?.media ?? null;
  const featuredDepts = departments.filter((d) => d.featured).slice(0, 12);
  // Letters that have at least one disease (department "conditions we treat"), for the home A to Z.
  const diseaseLetters = new Set(departments.flatMap((d) => ((d as { conditions?: { en: string }[] | null }).conditions ?? []).map((c) => c.en.trim()[0]?.toUpperCase() ?? "")));
  // Published mainbar banners are authoritative. Gallery "hero" photos remain the approved fallback.
  const heroSlides = mainbarBanners.items.flatMap((b) => (b.media ? [b.media] : []));
  if (!heroSlides.length) heroSlides.push(...heroItems.flatMap((g) => (g.media ? [g.media] : [])));
  if (!heroSlides.length && hero) heroSlides.push(hero);
  const emergencyPhoto = emergencyItems.find((g) => g.media)?.media ?? null;
  // Emergency banner photo: the hospital building from the media library (any gallery photo if missing).
  const building = gallery.find((g) => g.media?.altEn.startsWith("Hospital building"))?.media ?? hero;
  // Top 5 Heads of Department: the featured departments in display order that have a head (MOCK seed data).
  const docById = new Map(doctors.map((d) => [d.id, d]));
  const opdByDoctor = new Map(inOpd.map((o) => [o.doctor.id, o]));
  // Today's OPD times per department (for the live "Open now / Opens at" badges).
  const slotsByDept = new Map<string, { start: number; end: number }[]>();
  for (const o of inOpd) slotsByDept.set(o.department.id, [...(slotsByDept.get(o.department.id) ?? []), { start: o.startMinute, end: o.endMinute }]);
  // "Opens at {time}" stays a raw template: the browser fills in {time}.
  const openLabels = { now: t("openNow"), opensAt: t.raw("opensAt") as string, done: t("doneToday"), notToday: t("notTodayShort") };
  const langName = new Intl.DisplayNames([locale === "en" ? "en" : "te"], { type: "language" });
  const hods = departments
    .filter((d) => d.featured && d.hodDoctorId && docById.has(d.hodDoctorId))
    .slice(0, 5)
    .map((dept) => ({ dept, doc: docById.get(dept.hodDoctorId!)! }));
  const fig = settings.figures;

  const quick = [
    { label: t("quickDoctors"), href: h("/opd-today"), icon: Stethoscope },
    { label: t("quickQueue"), href: h("/queue"), icon: Users },
    // Reports: the site's /reports page (mobile + code). Bills are paid in the patient portal.
    { label: t("quickReports"), href: h("/reports"), icon: FileText },
    ...(PATIENT_PORTAL ? [{ label: t("quickPay"), href: PATIENT_PORTAL, icon: CreditCard }] : []),
    { label: t("quickTest"), href: h("/book-test"), icon: FlaskConical },
    { label: t("quickAmbulance"), href: h("/ambulance"), icon: Ambulance, red: true },
  ];

  return (
    <>
      {/* Hero: full-bleed photos (cross-fade every 5 s) under the see-through header; the heading, a big search bar and one joined bar of two actions (Book appointment, Book a test). */}
      {/* Fills the whole screen below the 40px top strip (the header sits over the photo). */}
      <section className="relative isolate -mt-[72px] flex min-h-[calc(100svh-40px)] flex-col justify-end bg-navy-hero text-white" data-testid="hero">
        <HeroSlides
          slides={heroSlides}
          locale={locale}
          intervalMs={mainbarBanners.carousel?.intervalMs}
          transitionMs={mainbarBanners.carousel?.transitionMs}
          autoplay={mainbarBanners.carousel?.autoplay}
        />
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-navy-hero/85 via-navy-hero/35 to-black/20" aria-hidden />
        <div className="page flex flex-col items-center pb-36 pt-[calc(72px+3rem)] text-center md:pb-24">
          {/* Centred over the photo by design (data-align=center: the alignment test skips it). */}
          <h1 className="max-w-4xl text-[2.25rem] font-bold leading-tight drop-shadow-[0_2px_16px_rgba(0,0,0,0.35)] md:text-display" data-align="center">
            {t("heroTitle")}
          </h1>
          <div className="mt-6 w-full max-w-3xl">
            <HeroSearch locale={locale} label={tn("search")} placeholder={t("heroSearch")} typeLabels={{ department: tn("departments"), doctor: tn("doctors"), service: tn("services"), package: tn("packages") }} />
          </div>
          {/* Two actions joined in one bar (a thin line between them). */}
          <div className="mt-5 grid w-full max-w-md grid-cols-2 sm:inline-grid sm:w-auto sm:max-w-none sm:min-w-[24rem] gap-px overflow-hidden rounded-[16px] bg-white/30 ring-1 ring-white/40 backdrop-blur" data-testid="hero-actions">
            <BookButton label={ta("book")} arrow t="light" className={heroAction} testId="hero-book" />
            <Link prefetch={false} href={h("/book-test")} className={heroAction} data-testid="hero-book-test">
              {tn("bookTest")}
              <ArrowRight className="size-4 shrink-0" aria-hidden />
            </Link>
          </div>
        </div>
      </section>

      {/* Quick access: round icon buttons, 6 across on desktop, 3x2 on mobile (10.5). */}
      <Band reveal className="py-6 md:py-8">
        <h2 className="sr-only">{t("quickTitle")}</h2>
        <ul className="grid grid-cols-3 gap-y-6 md:grid-cols-6" data-testid="quick-access">
          {quick.map(({ label, href, icon: Icon, red }) => (
            <li key={label} className="flex justify-center">
              <Link prefetch={false} href={href} className="group flex w-28 flex-col items-center gap-2 text-center">
                <span className={`flex size-16 items-center justify-center rounded-full ring-1 transition-colors md:size-20 ${red ? "bg-red text-white ring-red" : "bg-soft text-navy ring-line group-hover:bg-navy group-hover:text-white"}`}>
                  <Icon className="size-7" strokeWidth={1.75} aria-hidden />
                </span>
                <span className="text-small font-medium leading-snug text-ink">{label}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Band>

      {/* Today at the hospital: the doctors in OPD today as real people (photo strip with live Now / Later
          / Done marks), then "Find a doctor in 3 taps". */}
      <Band reveal className="!pb-0">
        <OpdNow
          locale={locale}
          labels={{ live: t("todayLive"), title: t("opdNowTitle"), count: t("opdNowCount"), nowCount: t("opdNowNowCount"), seeAll: t("opdNowSeeAll"), seeAllHref: h("/opd-today"), now: t("statusNow"), later: t("statusLater"), done: t("statusDone"), none: "" }}
          doctors={[...inOpd]
            .sort((a, b) => a.startMinute - b.startMinute)
            .map((o) => {
              const doc = docById.get(o.doctor.id);
              return { id: o.doctor.id, name: tx(o.doctor, "name", locale), dept: tx(o.department, "name", locale), href: h(`/doctors/${o.doctor.slug}`), photo: doc?.photoMedia ?? null, start: o.startMinute, end: o.endMinute, time: span(o.startMinute, o.endMinute, locale) };
            })}
        />
      </Band>

      <Band reveal labelledBy="h-finder">
        <SectionHead id="h-finder" a={t("finderTitleA")} b={t("finderTitleB")} lead={t("finderLead")} />
        <div className="mt-6">
          <DoctorFinder
            locale={locale}
            labels={{
              step1: t("finderStep1"),
              step2: t("finderStep2"),
              step3: t("finderStep3"),
              problems: { heart: t("pHeart"), bones: t("pBones"), child: t("pChild"), women: t("pWomen"), eyes: t("pEyes"), ent: t("pEnt"), brain: t("pBrain"), stomach: t("pStomach"), kidney: t("pKidney"), skin: t("pSkin"), breath: t("pBreath"), fever: t("pFever") },
              today: tc("today"),
              tomorrow: t("finderTomorrow"),
              weekdays: tc.raw("weekdays") as string[],
              pickFirst: t("finderPick"),
              loading: t("finderLoading"),
              none: t("finderNone"),
              room: tc("room"),
              book: t("finderBook"),
              error: t("finderError"),
            }}
          />
        </div>
      </Band>

      {/* Heads of Department: one wide banner at a time (auto-advancing carousel), not a grid. */}
      <Band reveal labelledBy="h-doctors">
        <SectionHead id="h-doctors" a={t("doctorsTitleA")} b={t("doctorsTitleB")} action={{ label: t("findDoctors"), href: h("/doctors") }} />
        <div className="mt-6">
          <HodCarousel
            labels={{ region: t("hodRegion"), prev: t("hodPrev"), next: t("hodNext"), pause: t("hodPause"), play: t("hodPlay"), slides: hods.map(({ doc }, k) => t("hodSlide", { n: k + 1, total: hods.length, name: tx(doc, "name", locale) })) }}
            slides={hods.map(({ doc, dept }, k) => {
              const expertise = (doc.expertise ?? []).slice(0, 3).map((x) => lt(x, locale)).filter(Boolean);
              const o = opdByDoctor.get(doc.id);
              const facts = [
                { icon: GraduationCap, label: t("hodQualifications"), value: tx(doc, "qualifications", locale) },
                { icon: Award, label: t("hodExperience"), value: t("hodYears", { years: doc.experienceYears }) },
                { icon: Languages, label: t("hodLanguages"), value: t("hodSpeaks", { langs: doc.languages.map((l) => langName.of(l) ?? l).join(", ") }) },
                { icon: IndianRupee, label: tc("fee"), value: `${tc("fee")} ${rupees(doc.consultationFeePaise)}` },
                { icon: CalendarClock, label: t("hodOpd"), value: o ? `${tc("available")} · ${span(o.startMinute, o.endMinute, locale)}` : tc("notToday") },
              ];
              return (
                // The doctor (background-removed portrait) stands on the bottom edge on the right, over a deep
                // navy gradient with a soft light glow behind; text on the left. Phones: portrait on top, text below.
                // A drawn placeholder (no real photo yet) sits in a soft round frame instead.
                <article key={doc.id} className="relative isolate overflow-hidden rounded-panel bg-gradient-to-br from-navy to-navy-deep text-white md:flex md:min-h-[320px] md:items-center" data-testid="hod-banner" data-doctor={doc.id} data-department={dept.id}>
                  <div className="absolute -z-10 h-80 w-80 rounded-full bg-sky/25 blur-3xl max-md:left-1/2 max-md:top-6 max-md:-translate-x-1/2 md:bottom-[-20%] md:right-[12%] md:h-[24rem] md:w-[24rem]" aria-hidden />
                  {doc.photoMedia && !doc.photoMedia.url.endsWith(".svg") ? (
                    <Photo media={doc.photoMedia} locale={locale} cutout sizes="(min-width: 768px) 40vw, 100vw" priority={k === 0} className="h-56 w-full sm:h-64 md:absolute md:bottom-0 md:right-[4%] md:h-[96%] md:w-[44%]" />
                  ) : (
                    <div className="flex justify-center pt-6 md:absolute md:inset-y-0 md:right-[10%] md:items-center md:pt-0">
                      <Photo media={doc.photoMedia} locale={locale} sizes="18rem" className="size-44 rounded-full ring-4 ring-white/15 md:size-56" />
                    </div>
                  )}
                  <div className="min-w-0 px-6 pb-20 pt-2 md:max-w-[56%] md:px-12 md:py-9">
                    <p className="text-small font-semibold uppercase tracking-wide text-sky">{t("hodEyebrow")}</p>
                    <Link prefetch={false} href={h(`/doctors/${doc.slug}`)} className="mt-1.5 block text-[1.75rem] font-bold leading-tight hover:underline md:text-[2rem]">
                      {tx(doc, "name", locale)}
                    </Link>
                    <p className="mt-1 text-h3 font-medium text-white/90">{t("hodRole", { department: tx(dept, "name", locale) })}</p>
                    {/* What they treat: up to three specialities as quiet tags (department summary if none). */}
                    {expertise.length ? (
                      <ul className="mt-4 flex flex-wrap gap-2" data-testid="hod-expertise">
                        {expertise.map((x) => (
                          <li key={x} className="rounded-full bg-white/10 px-3 py-1 text-small text-white/90 ring-1 ring-white/15">
                            {x}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="mt-3 text-body text-white/85">{tx(dept, "summary", locale)}</p>
                    )}
                    {/* Key facts, one line each with an icon. */}
                    <dl className="mt-5 grid gap-x-6 gap-y-2 text-small text-white/85 sm:grid-cols-2" data-testid="hod-facts">
                      {facts.map(({ icon: Icon, label, value }) => (
                        <div key={label} className="flex min-w-0 items-center gap-2">
                          <Icon className="size-4 shrink-0 text-sky" aria-hidden />
                          <dt className="sr-only">{label}</dt>
                          <dd className="min-w-0 truncate">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <BookButton label={t("hodBook")} arrow aria={`${ta("book")}: ${tx(doc, "name", locale)}`} t="danger" detail={{ doctorId: doc.id, departmentId: dept.id }} className="absolute bottom-5 right-5 h-11 min-h-11 min-w-0 gap-1.5 px-4 text-small sm:h-11 md:bottom-7 md:right-7" testId="hod-book" />
                </article>
              );
            })}
          />
        </div>
      </Band>

      {/* 12 featured departments: one large photo panel + a two-column list with thin dividers. */}
      <Band reveal tone="soft" labelledBy="h-depts">
        <SectionHead id="h-depts" a={t("departmentsTitleA")} b={t("departmentsTitleB")} lead={t("departmentsLead")} action={{ label: tn("seeAll"), href: h("/departments") }} />
        <div className="mt-6 two-col">
          {featuredDepts[0] ? (
            <Link prefetch={false} href={h(`/departments/${featuredDepts[0].slug}`)} className="group relative block min-h-80 overflow-hidden rounded-panel bg-navy-hero">
              <Photo media={featuredDepts[0].heroMedia} locale={locale} sizes="400px" className="absolute inset-0 opacity-75 transition-transform duration-500 group-hover:scale-[1.03]" />
              <div className="absolute inset-0 bg-gradient-to-t from-navy-hero via-navy-hero/30 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                <p className="text-h2 font-bold">{tx(featuredDepts[0], "name", locale)}</p>
                <p className="mt-1 line-clamp-2 text-small text-white/85">{tx(featuredDepts[0], "summary", locale)}</p>
              </div>
            </Link>
          ) : null}
          <Panel className="p-0 md:p-0">
            <ul className="grid sm:grid-cols-2">
              {featuredDepts.slice(1).map((d) => (
                <li key={d.id} className="border-b border-line sm:odd:border-r">
                  <Link prefetch={false} href={h(`/departments/${d.slug}`)} className="grid min-h-16 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-6 py-3 hover:bg-soft">
                    <span className="min-w-0">
                      <span className="block truncate text-body font-semibold text-ink">{tx(d, "name", locale)}</span>
                      <OpenBadge className="mt-1" locale={locale} slots={slotsByDept.get(d.id) ?? []} fallback={openDepts.has(d.id) ? tc("available") : tc("notToday")} labels={openLabels} />
                    </span>
                    <span className="text-navy" aria-hidden>
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </Band>

      {/* A to Z (diseases): round letters on the left (a letter with no disease is disabled), a search on the
          right; both open /a-z on the Diseases tab. Open layout, no box. */}
      <Band reveal labelledBy="h-az">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-14">
          <div className="min-w-0">
            <h2 id="h-az" className="text-h2 font-bold text-ink">
              {tf("azHomeLetters")}
            </h2>
            <ul className="mt-5 flex flex-wrap gap-2.5" data-testid="home-az-letters">
              {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((l) => (
                <li key={l}>
                  {diseaseLetters.has(l) ? (
                    <Link prefetch={false} href={h(`/a-z?tab=diseases&letter=${l}`)} className="flex size-12 items-center justify-center rounded-full border border-navy/50 text-body font-semibold text-navy transition-colors hover:border-navy hover:bg-navy hover:text-white" data-letter={l}>
                      {l}
                    </Link>
                  ) : (
                    <span className="flex size-12 items-center justify-center rounded-full border border-line text-body text-line" aria-hidden>
                      {l}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
          <div className="min-w-0">
            <h3 className="text-h2 font-bold text-ink">{tf("azHomeSearchTitle")}</h3>
            <form action={h("/a-z")} role="search" className="relative mt-5" data-testid="home-az-search">
              <input type="hidden" name="tab" value="diseases" />
              <label htmlFor="home-az-q" className="sr-only">
                {tf("azHomeSearchTitle")}
              </label>
              <input id="home-az-q" name="q" type="search" placeholder={tf("azSearch")} className="h-14 w-full rounded-full border border-navy/30 bg-white pl-6 pr-16 text-body text-ink placeholder:text-muted-foreground focus:border-navy focus:outline-none focus:ring-4 focus:ring-navy/10" />
              <button type="submit" aria-label={tf("azGo")} className="absolute right-1.5 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-navy text-white hover:bg-navy-deep">
                <Search className="size-5" aria-hidden />
              </button>
            </form>
            <p className="mt-4 text-body text-muted-foreground">{tf("azHomeSearchLead")}</p>
            <Link prefetch={false} href={h("/a-z")} className="mt-2 inline-flex min-h-11 items-center gap-1 font-semibold text-navy underline-offset-4 hover:underline">
              {tn("aToZ")}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
      </Band>

      {/* Apollo-style services master-detail. */}
      <Band reveal labelledBy="h-svc">
        <SectionHead id="h-svc" a={t("servicesTitleA")} b={t("servicesTitleB")} lead={t("servicesLead")} action={{ label: tn("seeAll"), href: h("/services") }} />
        <div className="mt-6">
          <ServicesPanel
            locale={locale}
            labels={{ knowMore: ta("knowMore"), procedures: tn("services"), list: tn("departments") }}
            depts={featuredDepts.slice(0, 8).map((d) => ({
              id: d.id,
              slug: d.slug,
              name: tx(d, "name", locale),
              summary: tx(d, "overview", locale) || tx(d, "summary", locale),
              media: d.heroMedia,
              services: services.filter((s) => s.departmentId === d.id).map((s) => ({ slug: s.slug, name: tx(s, "name", locale), summary: tx(s, "summary", locale) })),
            }))}
          />
        </div>
      </Band>

      {/* 4 popular packages as an open price list straight on the page (no panel, no banner): thin lines
          between rows; the whole row highlights and its arrow slides on hover. One text line to Book a test. */}
      <Band reveal tone="soft" labelledBy="h-pkg">
        <SectionHead id="h-pkg" a={t("packagesTitleA")} b={t("packagesTitleB")} lead={t("packagesLead")} action={{ label: tn("seeAll"), href: h("/packages") }} />
        <ul className="mt-6 border-t border-navy/20" data-list="package-rows">
          {packages
            .filter((p) => p.featured)
            .slice(0, 4)
            .map((p) => (
              <li key={p.id} className="border-b border-navy/10" data-row>
                <Link prefetch={false} href={h(`/packages/${p.slug}`)} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 py-4 transition-colors hover:bg-white/70 md:grid-cols-[minmax(0,1fr)_var(--width-price)_var(--width-price)_2.5rem] md:py-5">
                  <span className="min-w-0">
                    <span className="block truncate text-body font-semibold text-ink group-hover:text-navy md:text-[1.125rem]">{tx(p, "name", locale)}</span>
                    <span className="block truncate text-small text-muted-foreground">{tx(p, "summary", locale)}</span>
                  </span>
                  <span className="hidden text-right text-small text-muted-foreground line-through md:block">{p.mrpPaise && p.mrpPaise > p.pricePaise ? rupees(p.mrpPaise) : ""}</span>
                  <span className="text-right text-h3 font-bold text-navy">{rupees(p.pricePaise)}</span>
                  <ArrowRight className="hidden size-5 justify-self-end text-navy transition-transform duration-200 group-hover:translate-x-1 md:block" aria-hidden />
                </Link>
              </li>
            ))}
        </ul>
        <p className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-1 text-body text-muted-foreground">
          <FlaskConical className="size-5 text-navy" aria-hidden />
          {t("bookTestSub", { tests: testCount })}
          <Link prefetch={false} href={h("/book-test")} className="inline-flex min-h-11 items-center gap-1 font-semibold text-navy underline-offset-4 hover:underline">
            {tn("bookTest")}
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </p>
      </Band>

      {/* Download your reports: heading, one line, the 3 steps and the button (open layout, no box). */}
      <Band reveal labelledBy="h-reports">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-10" data-testid="home-reports">
          <div className="min-w-0">
            <h2 id="h-reports" className="h-split text-h2 text-ink md:text-[2.25rem] md:leading-tight">
              {tf("reportsTitleA")} <em>{tf("reportsTitleB")}</em>
            </h2>
            <p className="mt-2 max-w-2xl text-body text-muted-foreground">{tf("reportsLead")}</p>
            <ol className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-small font-semibold text-navy">
              {[tf("reportsStep1"), tf("reportsStep2"), tf("reportsStep3")].map((s, i) => (
                <li key={s} className="flex items-center gap-2">
                  {i ? <span className="h-px w-6 bg-navy/30" aria-hidden /> : null}
                  <span className="flex size-7 items-center justify-center rounded-full bg-soft">{i + 1}</span>
                  {s}
                </li>
              ))}
            </ol>
          </div>
          <Link prefetch={false} href={h("/reports")} className="inline-flex h-14 items-center justify-center gap-2 rounded-base bg-navy px-8 text-body font-semibold text-white transition-colors hover:bg-navy-deep" data-testid="home-reports-btn">
            <FileText className="size-5" aria-hidden />
            {tf("reportsBtn")}
          </Link>
        </div>
      </Band>

      {/* Request a call back: one card (navy side with what to expect, the short form beside it). */}
      <Band reveal labelledBy="h-callback">
        <CallbackCard text={cbText} locale={locale} />
      </Band>

      {/* Emergency and ambulance. */}
      {/* Emergency: the emergency-entrance photo fills the right half edge to edge and melts into the
          navy on its left; one left-aligned column of text and two equal buttons. Phones: photo on top. */}
      <section aria-labelledby="h-emergency" className="relative isolate overflow-hidden bg-navy-hero text-white" data-testid="emergency-banner">
        <div className="relative aspect-[16/10] md:absolute md:inset-y-0 md:right-0 md:aspect-auto md:w-[52%]" data-testid="emergency-photo">
          <Photo media={emergencyPhoto ?? building} locale={locale} sizes="(min-width: 768px) 52vw, 100vw" className="absolute inset-0" />
          <div className="absolute inset-0 bg-gradient-to-t from-navy-hero via-navy-hero/20 to-transparent md:bg-gradient-to-r md:from-navy-hero md:via-navy-hero/40 md:to-transparent" aria-hidden />
        </div>
        <div className="absolute -left-24 top-1/2 -z-10 h-96 w-96 -translate-y-1/2 rounded-full bg-red/25 blur-3xl" aria-hidden />
        <div className="page relative py-8 md:py-14">
          <div className="min-w-0 md:max-w-[46%]" data-testid="emergency-text">
            <p className="inline-flex items-center gap-2 rounded-full bg-red px-3.5 py-1 text-small font-bold uppercase tracking-wide">
              <span className="live-dot relative inline-block size-2 rounded-full bg-white" aria-hidden />
              {t("emergencyPhoto")}
            </p>
            <h2 id="h-emergency" className="mt-4 text-[2rem] font-bold leading-tight md:text-[2.75rem]">
              {t("emergencyTitle")}
            </h2>
            <p className="mt-3 max-w-xl text-body text-white/85 md:text-[1.125rem]">{t("emergencySub")}</p>
            {/* Two equal buttons: same height and width, label centred, 12px apart. */}
            <div className="mt-7 grid gap-3 sm:w-max sm:grid-cols-2" data-testid="emergency-actions">
              <CallButton label={`${contact.emergency}`} href={tel(contact.emergency)} t="danger" className="w-full" />
              <Link prefetch={false} href={h("/ambulance")} className="inline-flex min-h-12 w-full min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base bg-white px-5 py-2 text-center text-body font-semibold leading-tight text-navy transition-colors hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-12 sm:whitespace-nowrap sm:py-0">
                <Ambulance className="size-5 shrink-0" aria-hidden />
                {ta("requestAmbulance")}
              </Link>
            </div>
            {/* What is open round the clock: one line, thin dividers. */}
            <ul className="mt-6 flex flex-wrap items-center gap-y-2 border-t border-white/15 pt-5 text-small text-white/80">
              {[
                [Siren, t("emFactEmergency")],
                [HeartPulse, t("emFactTrauma")],
                [Activity, t("emFactIcu")],
              ].map(([Icon, label], k) => {
                const I = Icon as typeof Siren;
                return (
                  <li key={String(label)} className={`flex items-center gap-2 ${k ? "ml-4 border-l border-white/20 pl-4" : ""}`}>
                    <I className="size-4 text-[#ff8a95]" aria-hidden />
                    {String(label)}
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      {/* Insurance and schemes: a navy panel with the promise and the desk on the left, the schemes as a
          list of rows on the right; the insurers slide along underneath. */}
      <Band reveal tone="soft" labelledBy="h-schemes">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-8">
          <div className="relative isolate flex flex-col overflow-hidden rounded-[28px] bg-gradient-to-br from-navy to-navy-deep p-7 text-white md:p-10" data-testid="insurance-panel">
            <div className="absolute -bottom-28 -right-20 -z-10 h-80 w-80 rounded-full bg-sky/25 blur-3xl" aria-hidden />
            <ShieldCheck className="size-10 text-sky" strokeWidth={1.5} aria-hidden />
            <h2 id="h-schemes" className="mt-4 text-[1.75rem] font-bold leading-tight md:text-[2.25rem]">
              {t("schemesTitleA")} {t("schemesTitleB")}
            </h2>
            <p className="mt-3 text-body text-white/80">{t("schemesLead")}</p>
            <ul className="mt-6 space-y-3">
              {[t("insPoint1"), t("insPoint2"), t("insPoint3")].map((x) => (
                <li key={x} className="flex items-start gap-3 text-body">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-[#4ade80]" aria-hidden />
                  {x}
                </li>
              ))}
            </ul>
            <div className="mt-6 lg:mt-auto lg:pt-8">
              <a href={tel(contact.reception)} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-base bg-white px-6 py-2 text-center text-body font-semibold leading-tight text-navy transition-colors hover:bg-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white sm:h-12 sm:w-auto sm:min-w-[var(--width-btn)] sm:py-0" data-testid="insurance-desk">
                <Phone className="size-5 shrink-0" aria-hidden />
                {t("schemesDesk")}
              </a>
            </div>
          </div>
          <div className="min-w-0 rounded-[28px] bg-white px-6 py-4 ring-1 ring-line/70 md:px-8">
            <h3 className="pt-3 text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("schemesGovt")}</h3>
            <ul className="mt-1" data-testid="scheme-rows">
              {schemes
                .filter((s) => s.kind !== "insurance")
                .map((s) => {
                  const Icon = s.kind === "employer" ? Briefcase : Landmark;
                  return (
                    <li key={s.id} className="border-b border-line last:border-0" data-row>
                      <Link prefetch={false} href={h(`/schemes/${s.slug}`)} className="group grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-4 py-3" aria-label={`${t("schemesCheck")}: ${tx(s, "name", locale)}`}>
                        <span className="flex size-11 items-center justify-center rounded-full bg-soft text-navy transition-colors group-hover:bg-navy group-hover:text-white" aria-hidden>
                          <Icon className="size-5" strokeWidth={1.75} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-body font-semibold text-ink">{tx(s, "name", locale)}</span>
                          <span className="block truncate text-small text-muted-foreground">{tx(s, "summary", locale)}</span>
                        </span>
                        <span className="hidden items-center gap-1 whitespace-nowrap text-small font-semibold text-navy group-hover:underline sm:inline-flex">
                          {t("schemesCheck")}
                          <ChevronRight className="size-4" aria-hidden />
                        </span>
                        <ChevronRight className="size-5 text-navy sm:hidden" aria-hidden />
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        </div>

        {/* Insurer and TPA names sliding forever (grey, colour on hover, pauses on hover). Until an insurer
            has a logo in the media library its name is shown as a wordmark. */}
        {insurers.length ? (
          <div className="mt-10">
            <h3 className="text-center text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("schemesInsurers")}</h3>
            <div className="marquee relative mt-4 overflow-hidden py-4 [mask-image:linear-gradient(90deg,transparent,#000_8%,#000_92%,transparent)]" data-testid="insurer-marquee">
              <div className="marquee-track">
                {[0, 1].map((copy) => (
                  <ul key={copy} className={`flex shrink-0 items-center ${copy ? "marquee-copy" : ""}`} aria-hidden={copy ? true : undefined}>
                    {insurers.map((ins) => (
                      <li key={ins.id} className="group flex h-14 shrink-0 items-center px-8 md:px-10">
                        {ins.logoMedia ? (
                          <Photo media={ins.logoMedia} locale={locale} sizes="160px" className="h-10 w-36 grayscale transition duration-300 group-hover:grayscale-0 [&_img]:!object-contain" />
                        ) : (
                          <span className="inline-flex items-center gap-2.5 whitespace-nowrap text-[1.125rem] font-bold tracking-tight text-[#6b7280] transition-colors duration-300 group-hover:text-navy">
                            <span className="flex size-8 items-center justify-center rounded-full bg-[#e5e7eb] text-small text-[#6b7280] transition-colors duration-300 group-hover:bg-red group-hover:text-white" aria-hidden>
                              {ins.nameEn.charAt(0)}
                            </span>
                            {tx(ins, "name", locale)}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </Band>

      {/* Why Narayana: the four figures, then the reasons in three open
          columns (icon, title, one sentence; thin lines, no boxes). Text: admin page `hospital.home-why`. */}
      {fig || why ? (
        <Band reveal tone="soft" labelledBy="h-why">
          <SectionHead id="h-why" a={t("whyTitleA")} b={t("whyTitleB")} />
          {fig ? (
            <dl className="mt-6 grid grid-cols-2 gap-6 md:grid-cols-4">
              {[
                [t("whyBeds"), fig.beds],
                [t("whyDoctors"), fig.doctors],
                [t("whyDepartments"), fig.departments],
                [t("whyYears"), fig.years],
              ].map(([k, v]) => (
                <div key={String(k)} className="flex flex-col-reverse border-t-2 border-navy pt-4">
                  <dt className="mt-2 text-body text-muted-foreground">{k}</dt>
                  <dd className="text-display font-bold leading-none text-navy">{v}+</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {why?.reasons.length ? (
            <ul className="mt-10 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3" data-testid="why-reasons">
              {why.reasons.map((r, k) => {
                const Icon = WHY_ICONS[k % WHY_ICONS.length]!;
                return (
                  <li key={r.title} className="flex gap-4 border-t border-navy/15 py-6">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-navy text-white" aria-hidden>
                      <Icon className="size-5" strokeWidth={1.75} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-h3 font-bold leading-snug text-ink">{r.title}</p>
                      <p className="mt-1.5 text-body text-muted-foreground">{r.text}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
          <p className="mt-2 text-small text-muted-foreground">({tc("sample")})</p>
        </Band>
      ) : null}

      {/* Take a virtual tour: one large media panel (the first stop's photo) with a play button. */}
      {tour.stops.length ? (
        <Band reveal labelledBy="h-tour">
          <SectionHead id="h-tour" a={tf("tourTitleA")} b={tf("tourTitleB")} lead={tf("tourLead")} />
          <Link prefetch={false} href={h("/virtual-tour")} className="group relative mt-6 block aspect-[16/10] overflow-hidden rounded-[24px] bg-navy-hero md:aspect-[21/9]" data-testid="home-tour" aria-label={tf("tourStart")}>
            <Photo media={tour.stops.find((s) => s.photo)?.photo ?? null} locale={locale} sizes="100vw" className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.03]" />
            <div className="absolute inset-0 bg-gradient-to-t from-navy-hero/85 via-navy-hero/25 to-black/10" aria-hidden />
            <span className="absolute left-1/2 top-1/2 flex size-20 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-navy shadow-xl ring-8 ring-white/25 transition-transform duration-300 group-hover:scale-110 md:size-24">
              <Play className="ml-1 size-8 fill-current md:size-10" aria-hidden />
            </span>
            <span className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-5 text-white md:p-8">
              <span className="text-h3 font-bold md:text-h2">{tf("tourStart")}</span>
              <span className="hidden max-w-xl text-small text-white/85 md:block">{tour.stops.map((s) => s.name).join(" · ")}</span>
            </span>
          </Link>
        </Band>
      ) : null}

      {/* Patients speak: two drifting rows of stories and photos (MOCK stories are marked as samples). */}
      {stories.length ? (
        <section aria-labelledby="h-stories" className="reveal overflow-hidden py-6 md:py-8">
          <div className="page">
            <SectionHead id="h-stories" a={t("storiesTitleA")} b={t("storiesTitleB")} lead={t("storiesLead")} action={{ label: tn("seeAll"), href: h("/patient-stories") }} />
          </div>
          <div className="mt-6">
            <PatientsSpeak stories={stories} locale={locale} />
          </div>
          <p className="page mt-4 text-small text-muted-foreground">({tc("sample")})</p>
        </section>
      ) : null}

      {/* Next 3 health camps. */}
      {camps.length ? (
        <Band reveal labelledBy="h-camps">
          <SectionHead id="h-camps" a={t("campsTitleA")} b={t("campsTitleB")} />
          <ol className="mt-6 grid gap-6 md:grid-cols-3">
            {camps.slice(0, 3).map((c) => (
              <li key={c.id} className="overflow-hidden rounded-panel bg-white ring-1 ring-line">
                <Photo media={c.media} locale={locale} sizes="(min-width:768px) 33vw, 100vw" className="h-44" />
                <div className="p-5">
                  <p className="flex items-center gap-2 text-small font-semibold text-navy">
                    <CalendarClock className="size-4" aria-hidden />
                    {day(c.startsAt, locale)}
                  </p>
                  <p className="mt-2 text-body font-semibold text-ink">{tx(c, "title", locale)}</p>
                  <p className="mt-1 flex items-center gap-1.5 text-small text-muted-foreground">
                    <MapPin className="size-4" aria-hidden />
                    {tx(c, "venue", locale)}, {tx(c, "town", locale)}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Band>
      ) : null}

      {/* How to reach us. */}
      <Band reveal tone="soft" labelledBy="h-reach">
        <SectionHead id="h-reach" a={t("reachTitleA")} b={t("reachTitleB")} />
        <div className="mt-6 two-col">
          <Panel>
            <p className="text-body font-semibold text-ink">{lt(settings.address, locale)}</p>
            <ul className="mt-4 space-y-2">
              {(settings.landmarks ?? []).map((l) => (
                <li key={l.en} className="flex gap-2 text-body text-muted-foreground">
                  <MapPin className="mt-1 size-4 shrink-0 text-navy" aria-hidden />
                  {lt(l, locale)}
                </li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap gap-3">
              <DirectionsButton label={ta("directions")} href={contact.mapsUrl} t="primary" />
            </div>
          </Panel>
          <div className="relative min-h-72 overflow-hidden rounded-panel">
            <Photo media={hero} locale={locale} sizes="(min-width:1100px) 800px, 100vw" className="absolute inset-0" />
          </div>
        </div>
      </Band>

      {/* College strip. */}
      <Band reveal>
        <div className="flex flex-col gap-4 border-y border-line py-8 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-h3 font-bold text-navy">{t("collegeTitle")}</p>
            <p className="text-body text-muted-foreground">{t("collegeSub")}</p>
          </div>
          {COLLEGE ? (
            <a href={COLLEGE} className="inline-flex h-12 w-btn items-center justify-center rounded-base border border-navy text-body font-semibold text-navy hover:bg-navy hover:text-white">
              {ta("knowMore")}
            </a>
          ) : null}
        </div>
      </Band>

      {/* FAQ preview. */}
      <Band reveal labelledBy="h-faq">
        <SectionHead id="h-faq" a={t("faqTitleA")} b={t("faqTitleB")} />
        <Panel className="mt-6">
          <FaqList items={faqs.slice(0, 6).map((f) => ({ id: f.id, q: tx(f, "question", locale), a: tx(f, "answer", locale) }))} />
        </Panel>
      </Band>
    </>
  );
}
