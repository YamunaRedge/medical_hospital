import { getTranslations } from "next-intl/server";
import { CheckCircle2 } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";
import { BookButton, CallButton, DirectionsButton } from "@/components/actions";
import { JsonLd } from "@/components/json-ld";
import { Band, Disclaimer, NextStep, PageHead, Panel, Updated } from "@/components/sections";
import { stamp, tel } from "@/lib/format";
import { headOf, sectionsOf, type InfoPageData, type Section } from "@/lib/pages";
import { contactOf } from "@/lib/site";
import { hospitalSiteUrl } from "@/lib/deployment-urls";

export type Crumb = { label: string; href?: string };

const SITE = hospitalSiteUrl();

/** BreadcrumbList JSON-LD for a page (11). */
export function breadcrumbLd(crumbs: Crumb[], locale: string, path: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    // A group label (no page of its own) has no URL; the last crumb is this page.
    itemListElement: crumbs.map((c, i) => {
      const href = c.href ?? (i === crumbs.length - 1 ? `/${locale}${path}` : null);
      return { "@type": "ListItem", position: i + 1, name: c.label, ...(href ? { item: `${SITE}${href}` } : {}) };
    }),
  };
}

/** One text section in the shared two-column template: heading left, text right (10.5). */
export function TextSection({ s, className }: { s: Section; className?: string }) {
  const hid = `h-${s.id}`;
  return (
    <section aria-labelledby={hid} className={cn("two-col border-t border-line py-8 first:border-t-0 first:pt-0", className)} data-section={s.id}>
      <h2 id={hid} className="text-h3 font-bold text-ink">
        {s.heading}
      </h2>
      <div className="min-w-0">
        {s.kind === "list" ? (
          <ul className="grid gap-x-8 sm:grid-cols-2">
            {s.items.map((it, i) => (
              <li key={`${i}-${it}`} className="flex min-h-12 items-start gap-3 border-b border-line py-3 text-body">
                <CheckCircle2 className="mt-1 size-5 shrink-0 text-navy" aria-hidden />
                <span className="min-w-0">{it}</span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="max-w-3xl space-y-3">
            {s.paragraphs.map((p, i) => (
              <p key={`${i}-${p.slice(0, 24)}`} className="text-body leading-relaxed text-ink">
                {p}
              </p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/** The text sections of a page in one band (only the ids given, in that order, when `only` is set). */
export function TextSections({ page, locale, only, skip, tone = "plain" }: { page: InfoPageData; locale: string; only?: string[]; skip?: string[]; tone?: "plain" | "soft" }) {
  const all = sectionsOf(page, locale);
  const shown = only ? only.map((id) => all.find((s) => s.id === id)).filter((s): s is Section => !!s) : all.filter((s) => !skip?.includes(s.id));
  if (!shown.length) return null;
  return (
    <Band tone={tone}>
      <Panel>
        {shown.map((s) => (
          <TextSection key={s.id} s={s} />
        ))}
      </Panel>
    </Band>
  );
}

/**
 * The standard information page: breadcrumbs, H1 and summary from the page's text, its actions,
 * the text sections, any extra bands (children), "last updated", the next-step strip
 * (Book, Call, Directions) and, on clinical pages, the medical disclaimer.
 */
export async function InfoPage({
  page,
  locale,
  path,
  crumbs,
  actions,
  children,
  before,
  only,
  skip,
  clinical,
  jsonLd,
}: {
  page: InfoPageData;
  locale: string;
  path: string;
  crumbs: Crumb[];
  actions?: React.ReactNode;
  children?: React.ReactNode;
  before?: React.ReactNode;
  only?: string[];
  skip?: string[];
  clinical?: boolean;
  jsonLd?: unknown[];
}) {
  const [tc, ta, { contact }] = await Promise.all([getTranslations({ locale, namespace: "common" }), getTranslations({ locale, namespace: "actions" }), contactOf(locale)]);
  const head = headOf(page, locale);
  const all: Crumb[] = [{ label: tc("breadcrumbHome"), href: `/${locale}` }, ...crumbs, { label: head.title }];
  return (
    <>
      <JsonLd data={[breadcrumbLd(all, locale, path), ...(jsonLd ?? [])]} />
      <PageHead crumbs={all} title={head.title} summary={head.summary}>
        {actions}
      </PageHead>
      {before}
      <TextSections page={page} locale={locale} only={only} skip={skip} />
      {children}
      <div className="page pb-2">
        <Updated label={tc("lastUpdated", { time: stamp(page.updatedAt, locale) })} />
      </div>
      <NextStep title={tc("nextStep")}>
        <BookButton label={ta("book")} t="light" />
        <CallButton label={ta("call")} href={tel(contact.reception)} />
        <DirectionsButton label={ta("directions")} href={contact.mapsUrl} />
      </NextStep>
      {clinical ? <Disclaimer text={tc("disclaimer")} /> : null}
    </>
  );
}
