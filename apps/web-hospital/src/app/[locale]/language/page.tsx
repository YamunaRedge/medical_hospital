import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Band, PageHead } from "@/components/sections";
import { pageMeta } from "@/lib/pages";

/**
 * First-visit language chooser. A visitor who opens "/" with no saved language lands here
 * (see proxy.ts); either button opens the home page in that language, and the proxy remembers it
 * (nmh_locale cookie), so the chooser is shown only once.
 */
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "language" });
  return { ...pageMeta(locale, "/language", t("title"), t("hint")), robots: { index: false, follow: true } };
}

export default async function LanguagePage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("language");
  // Only a same-site path may be the destination (no open redirect).
  const raw = String((await searchParams).next ?? "");
  const next = /^\/(?!\/)[a-z0-9/-]*$/i.test(raw) ? raw.replace(/^\/(te|en)(?=\/|$)/, "") : "";
  const opts = [
    ["te", t("te"), t("teSub")],
    ["en", t("en"), t("enSub")],
  ] as const;
  return (
    <>
      <PageHead crumbs={[{ label: t("title") }]} title={t("title")} summary={t("hint")} />
      <Band>
        <ul className="grid gap-4 sm:grid-cols-2" data-testid="language-chooser">
          {opts.map(([code, label, sub]) => (
            <li key={code}>
              {/* A full navigation (not a client route change) so the locale cookie is set by the server. */}
              <a href={`/${code}${next}`} hrefLang={code} lang={code} className="flex min-h-32 flex-col items-center justify-center rounded-panel border-2 border-line bg-white p-6 text-center hover:border-navy focus-visible:border-navy">
                <span className="text-display font-bold leading-none text-navy">{label}</span>
                <span className="mt-2 text-body text-muted-foreground">{sub}</span>
              </a>
            </li>
          ))}
        </ul>
      </Band>
    </>
  );
}
