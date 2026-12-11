import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AlertTriangle, Ambulance, CheckCircle2, MapPin } from "lucide-react";
import { CallButton, DirectionsButton } from "@/components/actions";
import { Band, Disclaimer, Panel, Photo } from "@/components/sections";
import { get } from "@/lib/api";
import { lt, tel } from "@/lib/format";
import { contactOf } from "@/lib/site";
import type { Media } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "emergency" });
  return { title: t("title"), description: t("summary"), alternates: { canonical: `/${locale}/emergency`, languages: { te: "/te/emergency", en: "/en/emergency" } } };
}

export default async function Emergency({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, ta, tn] = await Promise.all([getTranslations("emergency"), getTranslations("common"), getTranslations("actions"), getTranslations("nav")]);
  const [{ contact, settings }, gallery] = await Promise.all([contactOf(locale), get<{ items: { media: Media | null }[] }>("/v1/public/gallery", { tags: ["gallery"] }).then((r) => r.items)]);
  const hero = gallery.find((g) => g.media?.url.endsWith(".webp"))?.media;
  const h = (p: string) => `/${locale}${p}`;
  return (
    <>
      <section className="relative isolate overflow-hidden bg-[#5c0610] text-white">
        <Photo media={hero} locale={locale} sizes="100vw" priority className="absolute inset-0 -z-10 opacity-25" />
        <div className="page py-12 md:py-16">
          <p className="text-small text-white/80">
            <Link prefetch={false} href={h("")} className="hover:underline">
              {tc("breadcrumbHome")}
            </Link>{" "}
            › {tn("emergency")}
          </p>
          <h1 className="mt-4 text-[2.25rem] font-bold leading-tight md:text-display" data-align="h1">
            {t("title")}
          </h1>
          <p className="mt-3 max-w-2xl text-body text-white/90 md:text-[1.25rem]">{t("summary")}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <CallButton label={t("callNow")} href="tel:108" t="light" className="text-red" />
            <CallButton label={`${t("callHospital")}: ${contact.emergency}`} href={tel(contact.emergency)} />
            <Link prefetch={false} href={h("/ambulance")} className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 whitespace-nowrap rounded-base border border-white px-5 text-body font-semibold hover:bg-white/10">
              <Ambulance className="size-5" aria-hidden />
              {ta("requestAmbulance")}
            </Link>
          </div>
        </div>
      </section>
      <Band>
        <div className="two-col">
          <Panel className="self-start border-l-4 border-red">
            <h2 className="flex items-center gap-2 text-h3 font-bold text-red">
              <AlertTriangle className="size-6" aria-hidden />
              {t("whatTitle")}
            </h2>
            <ul className="mt-4 space-y-3">
              {(t.raw("signs") as string[]).map((s) => (
                <li key={s} className="flex gap-3 text-body">
                  <span className="mt-2.5 size-2 shrink-0 rounded-full bg-red" aria-hidden />
                  {s}
                </li>
              ))}
            </ul>
          </Panel>
          <div className="space-y-8">
            <section aria-labelledby="h-do">
              <h2 id="h-do" className="text-h2 font-bold">
                {t("doTitle")}
              </h2>
              <ol className="mt-4 space-y-3">
                {(t.raw("do") as string[]).map((s, i) => (
                  <li key={s} className="grid grid-cols-[40px_minmax(0,1fr)] items-start gap-3 text-body">
                    <span className="flex size-10 items-center justify-center rounded-full bg-navy text-body font-bold text-white">{i + 1}</span>
                    <span className="pt-1.5">{s}</span>
                  </li>
                ))}
              </ol>
            </section>
            <section aria-labelledby="h-fac">
              <h2 id="h-fac" className="text-h3 font-bold">
                {t("facilities")}
              </h2>
              <ul className="mt-3 grid gap-x-6 sm:grid-cols-2">
                {(t.raw("facilityList") as string[]).map((s) => (
                  <li key={s} className="flex min-h-12 items-center gap-3 border-b border-line text-body">
                    <CheckCircle2 className="size-5 shrink-0 text-navy" aria-hidden />
                    {s}
                  </li>
                ))}
              </ul>
            </section>
            <section aria-labelledby="h-where" className="rounded-panel bg-soft p-6">
              <h2 id="h-where" className="flex items-center gap-2 text-h3 font-bold">
                <MapPin className="size-5 text-navy" aria-hidden />
                {t("where")}
              </h2>
              <p className="mt-2 text-body">{t("whereText")}</p>
              <p className="mt-1 text-body text-muted-foreground">{lt(settings.address, locale)}</p>
              <div className="mt-4">
                <DirectionsButton label={ta("directions")} href={contact.mapsUrl} t="primary" />
              </div>
            </section>
          </div>
        </div>
      </Band>
      <Disclaimer text={tc("disclaimer")} />
    </>
  );
}
