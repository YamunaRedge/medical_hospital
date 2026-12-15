import type { Metadata, Viewport } from "next";
import { Noto_Sans_Telugu, Roboto } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Shell } from "@/components/shell/shell";
import { routing } from "@/i18n/routing";
import { hospitalSiteUrl } from "@/lib/deployment-urls";
import "../globals.css";

// Only the weights the design uses (10.4 performance budget: fonts were the largest download).
// Regular + bold; italic bold for the key word of split headings. 300/500 fall back to 400.
// Not preloaded: on 4G a preload competes with the hero photo (the LCP). Text paints at once in
// the fallback (Android ships Noto Sans Telugu) and swaps when the web font arrives.
const roboto = Roboto({ subsets: ["latin"], weight: ["400", "700"], style: ["normal", "italic"], display: "swap", variable: "--font-latin", preload: false });
const telugu = Noto_Sans_Telugu({ subsets: ["telugu"], weight: ["400", "700"], display: "swap", variable: "--font-telugu", preload: false });

const SITE = hospitalSiteUrl();

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "meta" });
  return {
    metadataBase: new URL(SITE),
    title: { default: t("siteName"), template: `%s | ${t("siteName")}` },
    description: t("tagline"),
    openGraph: { siteName: t("siteName"), locale: locale === "en" ? "en_IN" : "te_IN", type: "website", images: ["/logo.png"] },
    alternates: { languages: { te: "/te", en: "/en" } },
  };
}

export const viewport: Viewport = { themeColor: "#023F75", width: "device-width", initialScale: 1 };

export default async function LocaleLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  // No site-wide client i18n provider: pages render their text on the server, and the few client
  // parts that translate (booking, queue, ambulance) get their own provider (IntlScope), so the
  // i18n runtime stays out of the home page's first-load JS (10.4).
  return (
    <html lang={locale} className={`${roboto.variable} ${telugu.variable} no-scrollbar`}>
      <body>
        <Shell locale={locale}>{children}</Shell>
      </body>
    </html>
  );
}
