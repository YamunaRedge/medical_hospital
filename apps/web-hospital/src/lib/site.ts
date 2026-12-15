import "server-only";
import { getTranslations } from "next-intl/server";
import type { MegaPanel, NavItem, NavLink } from "@nmh/ui/shell/types";
import { get } from "./api";
import { optionalPublicUrl } from "./deployment-urls";
import { lt, tx } from "./format";
import type { Department, Doctor, Settings } from "./types";

const COLLEGE = optionalPublicUrl(process.env.PUBLIC_COLLEGE_URL, "PUBLIC_COLLEGE_URL", "http://localhost:3001");
const PATIENT_PORTAL = optionalPublicUrl(process.env.PUBLIC_PATIENT_PORTAL_URL, "PUBLIC_PATIENT_PORTAL_URL", "http://localhost:3101");
/**
 * The patient portal is Phase 2 (owner, 2026-11-16): until it exists the header shows no "Patient login"
 * (it would open a dead page). Turn this on when the portal is running.
 */
export const PATIENT_PORTAL_LIVE = false;

export const settingsOf = async () => (await get<{ settings: Settings }>("/v1/public/settings", { tags: ["settings"] })).settings;

function phoneSetting(value: unknown, locale: string): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value !== "object" || value === null) return undefined;

  const localized = (key: string) => {
    const candidate = Reflect.get(value, key);
    return typeof candidate === "string" ? candidate : undefined;
  };
  const preferred = locale === "en" ? "en" : "te";
  const fallback = preferred === "en" ? "te" : "en";
  return localized(preferred) ?? localized(fallback);
}

export async function contactOf(locale: string) {
  const s = await settingsOf();
  return {
    settings: s,
    contact: {
      emergency: phoneSetting(s["phones.emergency"], locale) ?? "108",
      ambulance: phoneSetting(s["phones.ambulance"], locale) ?? "108",
      reception: phoneSetting(s["phones.reception"], locale) ?? "",
      whatsapp: phoneSetting(s["phones.whatsapp"], locale) ?? "",
      mapsUrl: s["maps.url"] ?? "https://maps.google.com/?q=Narayana+Hospital+Nellore",
    },
  };
}

/** Every page, grouped. The header, mobile sheet, footer and rail all read from here (10.2 #3: same order everywhere). */
export async function siteNav(locale: string) {
  const t = await getTranslations({ locale, namespace: "nav" });
  const h = (p: string) => `/${locale}${p}`;
  const [departments, doctors] = await Promise.all([
    get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((r) => r.items),
    get<{ items: Doctor[] }>("/v1/public/doctors", { tags: ["doctors"] }).then((r) => r.items),
  ]);
  const building = departments.find((d) => d.heroMedia?.url.endsWith(".webp"))?.heroMedia;
  const photo = building ? { src: building.url, alt: locale === "en" ? building.altEn : building.altTe } : undefined;
  const byCat = (cat: string) => departments.filter((d) => d.categoryKey === cat).slice(0, 8).map<NavLink>((d) => ({ label: tx(d, "name", locale), href: h(`/departments/${d.slug}`) }));
  const tm = await getTranslations({ locale, namespace: "home" });

  const deptMega: MegaPanel = {
    title: t("departments"),
    blurb: tm("departmentsLead"),
    photo,
    cta: { label: t("seeAll"), href: h("/departments") },
    groups: [
      { title: locale === "en" ? "Medical" : "వైద్య విభాగాలు", links: byCat("medical") },
      { title: locale === "en" ? "Surgical" : "శస్త్రచికిత్స విభాగాలు", links: byCat("surgical") },
      { title: locale === "en" ? "Diagnostics & support" : "పరీక్షలు & సహాయ విభాగాలు", links: [...byCat("diagnostic"), ...byCat("emergency"), ...byCat("support")].slice(0, 8) },
    ],
  };
  const docMega: MegaPanel = {
    title: t("doctors"),
    blurb: tm("doctorsLead"),
    photo,
    cta: { label: t("seeAll"), href: h("/doctors") },
    groups: [
      { title: t("dailyUse"), links: [{ label: t("opdToday"), href: h("/opd-today") }, { label: t("queue"), href: h("/queue") }, { label: t("book"), href: h("/book") }] },
      { title: t("doctors"), links: doctors.filter((d) => d.featured).slice(0, 6).map((d) => ({ label: tx(d, "name", locale), href: h(`/doctors/${d.slug}`) })) },
      { title: t("departments"), links: departments.filter((d) => d.featured).slice(0, 6).map((d) => ({ label: tx(d, "name", locale), href: h(`/doctors?department=${d.slug}`) })) },
    ],
  };

  // Patient information: the guide and visit pages, daily-use tools (Lab reports) and the finders (A to Z, tour).
  const infoMega: MegaPanel = {
    title: t("patientInfo"),
    blurb: locale === "en" ? "Everything for your visit: the guide, reports, and how to find your way." : "మీ సందర్శనకు కావలసినవన్నీ: మార్గదర్శి, రిపోర్టులు, దారి తెలుసుకోవడం.",
    photo,
    cta: { label: t("patientGuide"), href: h("/patient-guide") },
    groups: [
      { title: t("patientInfo"), links: [{ label: t("patientGuide"), href: h("/patient-guide") }, { label: t("about"), href: h("/about") }, { label: t("firstVisit"), href: h("/first-visit") }, { label: t("admissionDischarge"), href: h("/admission-discharge") }, { label: t("visitorInfo"), href: h("/visitors") }, { label: t("insurance"), href: h("/insurance") }] },
      { title: t("dailyUse"), links: [{ label: t("labReports"), href: h("/reports") }, { label: t("payBill"), href: h("/pay-bill") }, { label: t("trackBooking"), href: h("/track-booking") }, { label: t("bookTest"), href: h("/book-test") }] },
      { title: locale === "en" ? "Find your way" : "దారి తెలుసుకోండి", links: [{ label: t("aToZ"), href: h("/a-z") }, { label: t("virtualTour"), href: h("/virtual-tour") }, { label: t("opdToday"), href: h("/opd-today") }] },
    ],
  };

  const nav: NavItem[] = [
    { key: "doctors", label: t("doctors"), href: h("/doctors"), mega: docMega },
    { key: "departments", label: t("departments"), href: h("/departments"), mega: deptMega },
    { key: "services", label: t("services"), href: h("/services") },
    { key: "info", label: t("patientsShort"), href: h("/patient-guide"), mega: infoMega },
    // Owner's choice (2026-11-14): just these four, with the logo in the middle. Health packages,
    // Today's OPD, Emergency and Ambulance stay reachable from the menus, the top strip, the rail and the footer.
  ];

  const groups: { title: string; links: NavLink[] }[] = [
    {
      title: t("careAndTreatment"),
      links: [
        { label: t("doctors"), href: h("/doctors") },
        { label: t("departments"), href: h("/departments") },
        { label: t("services"), href: h("/services") },
        { label: t("packages"), href: h("/packages") },
      ],
    },
    {
      title: t("dailyUse"),
      links: [
        { label: t("book"), href: h("/book") },
        { label: t("opdToday"), href: h("/opd-today") },
        { label: t("queue"), href: h("/queue") },
        { label: t("labReports"), href: h("/reports") },
      ],
    },
    {
      title: t("patientInfo"),
      links: [
        { label: t("patientGuide"), href: h("/patient-guide") },
        { label: t("virtualTour"), href: h("/virtual-tour") },
        { label: t("aToZ"), href: h("/a-z") },
      ],
    },
    {
      title: t("aboutUs"),
      links: [
        { label: t("about"), href: h("/about") },
        { label: t("contact"), href: h("/contact") },
      ],
    },
    {
      title: t("legal"),
      links: [
        { label: t("terms"), href: h("/terms") },
        { label: t("privacy"), href: h("/privacy") },
        { label: t("disclaimer"), href: h("/disclaimer") },
        { label: t("legalAll"), href: h("/legal") },
      ],
    },
    {
      title: t("emergency"),
      links: [
        { label: t("emergency"), href: h("/emergency") },
        { label: t("ambulanceRequest"), href: h("/ambulance") },
      ],
    },
  ];
  return {
    nav,
    groups,
    allPages: [{ title: t("home"), links: [{ label: t("home"), href: h("") }] }, ...groups],
    collegeHref: COLLEGE,
    loginHref: PATIENT_PORTAL_LIVE ? PATIENT_PORTAL : null,
  };
}

export { lt };
