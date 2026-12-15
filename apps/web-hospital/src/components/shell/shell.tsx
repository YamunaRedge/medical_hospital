import { getTranslations } from "next-intl/server";
import { Building2, CalendarCheck, FlaskConical, Search, ShieldCheck, Stethoscope } from "lucide-react";
import { IconRail } from "@nmh/ui/shell/icon-rail";
import { MobileBar, SidePanel } from "@nmh/ui/shell/quick-bars";
import { SiteFooter } from "@nmh/ui/shell/site-footer";
import type { ShellLabels } from "@nmh/ui/shell/types";
import { BookingHost } from "@/components/booking/booking-host";
import { SiteClient } from "@/components/client/site-client";
import { PosterHost } from "@/components/poster/poster-host";
import { messagesFor } from "@/lib/messages";
import { LangPath } from "@/components/shell/lang-path";
import { lt } from "@/lib/format";
import { contactOf, siteNav } from "@/lib/site";
import { HeaderClient } from "./header-client";

export async function Shell({ locale, children }: { locale: string; children: React.ReactNode }) {
  const [t, ta, tu, tn, tm, tcb] = await Promise.all([
    getTranslations({ locale, namespace: "a11y" }),
    getTranslations({ locale, namespace: "actions" }),
    getTranslations({ locale, namespace: "util" }),
    getTranslations({ locale, namespace: "nav" }),
    getTranslations({ locale, namespace: "meta" }),
    getTranslations({ locale, namespace: "consentBar" }),
  ]);
  const [{ contact, settings }, site] = await Promise.all([contactOf(locale), siteNav(locale)]);
  const labels: ShellLabels = {
    skip: t("skip"),
    menu: t("menu"),
    close: t("close"),
    textSize: t("textSize"),
    smaller: t("smaller"),
    normal: t("normal"),
    larger: t("larger"),
    emergency: ta("emergency"),
    ambulance: tu("ambulance"),
    enquiry: tu("enquiry"),
    whatsapp: tu("whatsapp"),
    college: tu("college"),
    patientLogin: tu("patientLogin"),
    switchTo: tu("switchTo"),
    call: ta("call"),
    directions: ta("directions"),
    book: ta("book"),
    bookShort: ta("bookShort"),
    search: tn("search"),
    needHelp: ta("needHelp"),
    allPages: tn("allPages"),
  };
  const h = (p: string) => `/${locale}${p}`;
  const rail = [
    { label: tn("opdToday"), href: h("/opd-today"), icon: Stethoscope },
    { label: tn("departments"), href: h("/departments"), icon: Building2 },
    { label: tn("services"), href: h("/services"), icon: ShieldCheck },
    { label: tn("packages"), href: h("/packages"), icon: FlaskConical },
    { label: tn("book"), href: h("/book"), icon: CalendarCheck },
    { label: tn("doctors"), href: h("/doctors"), icon: Search },
  ];
  const typeLabels = { department: tn("departments"), doctor: tn("doctors"), service: tn("services"), package: tn("packages") };

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-base focus:bg-white focus:px-4 focus:py-3 focus:text-navy">
        {labels.skip}
      </a>
      <LangPath locale={locale} labels={labels} contact={contact} collegeHref={site.collegeHref} />
      <HeaderClient locale={locale} labels={labels} nav={site.nav} allPages={site.allPages} loginHref={site.loginHref} typeLabels={typeLabels} />
      <IconRail items={rail} />
      <main id="main" className="hospital-main min-h-[60vh]">
        {children}
      </main>
      <SiteFooter
        logo={{ src: "/logo.png", width: 380, height: 123 }}
        siteName={tm("siteName")}
        tagline={tm("tagline")}
        address={lt(settings.address, locale)}
        landmarks={(settings.landmarks ?? []).map((l) => lt(l, locale))}
        contact={contact}
        labels={{ emergency: labels.emergency, ambulance: labels.ambulance, enquiry: labels.enquiry, directions: labels.directions, timings: locale === "en" ? "Timings" : "సమయాలు" }}
        groups={site.groups}
        timings={[
          { label: tn("opdToday"), value: lt(settings["timings.opd"], locale) },
          { label: tn("emergency"), value: lt(settings["timings.emergency"], locale) },
          { label: tn("tests"), value: lt(settings["timings.lab"], locale) },
        ].filter((x) => x.value)}
        legal={`© ${new Date().getFullYear()} ${tm("siteName")}`}
      />
      <SidePanel labels={labels} contact={contact} emergencyHref={h("/emergency")} />
      <MobileBar labels={labels} contact={contact} emergencyHref={h("/emergency")} />
      <BookingHost locale={locale} messages={await messagesFor(["booking", "common"])} />
      <PosterHost locale={locale} closeLabel={(await getTranslations({ locale, namespace: "features" }))("posterClose")} />
      {/* Analytics consent (GA4 stays off until "Yes") and the offline-page service worker. */}
      <SiteClient labels={{ text: tcb("text"), accept: tcb("accept"), decline: tcb("decline"), more: tcb("more") }} privacyHref={h("/privacy")} />
    </>
  );
}
