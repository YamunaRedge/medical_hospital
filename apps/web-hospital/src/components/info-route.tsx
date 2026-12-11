import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InfoPage, type Crumb } from "@/components/info";
import { infoMeta, loadPage, type InfoPageData } from "@/lib/pages";

export type Group = "about" | "patientInfo" | "legal" | "dailyUse";
type Params = { params: Promise<{ locale: string }> };

/** Breadcrumb for a page's group (the group has no page of its own, so it is a label). */
export async function groupCrumb(locale: string, group: Group): Promise<Crumb> {
  if (group === "dailyUse") return { label: (await getTranslations({ locale, namespace: "nav" }))("dailyUse") };
  return { label: (await getTranslations({ locale, namespace: "groups" }))(group) };
}

/**
 * A text-only information page (its words come from the API: GET /v1/public/pages/<key>).
 * `extra` renders more bands after the text, with the loaded page and locale.
 */
export function infoRoute(opts: { key: string; path: string; group: Group; clinical?: boolean; actions?: (locale: string) => Promise<React.ReactNode> | React.ReactNode; extra?: (page: InfoPageData, locale: string) => Promise<React.ReactNode> | React.ReactNode }) {
  async function generateMetadata({ params }: Params): Promise<Metadata> {
    const { locale } = await params;
    return infoMeta(opts.key, locale, opts.path);
  }
  async function Page({ params }: Params) {
    const { locale } = await params;
    setRequestLocale(locale);
    const [page, crumb] = await Promise.all([loadPage(opts.key), groupCrumb(locale, opts.group)]);
    return (
      <InfoPage page={page} locale={locale} path={opts.path} crumbs={[crumb]} clinical={opts.clinical} actions={opts.actions ? await opts.actions(locale) : undefined}>
        {opts.extra ? await opts.extra(page, locale) : null}
      </InfoPage>
    );
  }
  return { generateMetadata, Page };
}
