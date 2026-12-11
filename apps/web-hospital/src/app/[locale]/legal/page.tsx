import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Accessibility, ChevronRight, FileCheck2, FileText, HeartHandshake, ScrollText, ShieldCheck, Stethoscope, type LucideIcon } from "lucide-react";
import { groupCrumb } from "@/components/info-route";
import { Band, PageHead } from "@/components/sections";
import { stamp } from "@/lib/format";
import { headOf, infoMeta, loadPage } from "@/lib/pages";

export const revalidate = 60;
type Params = { params: Promise<{ locale: string }> };

/** Every legal document, in this order. Each row shows the document's own title and summary (admin text). */
const DOCS: { path: string; key: string; icon: LucideIcon }[] = [
  { path: "/terms", key: "hospital.terms", icon: ScrollText },
  { path: "/privacy", key: "hospital.privacy", icon: ShieldCheck },
  { path: "/disclaimer", key: "hospital.disclaimer", icon: Stethoscope },
  { path: "/consent-notice", key: "hospital.consent", icon: FileCheck2 },
  { path: "/patient-rights", key: "hospital.rights", icon: HeartHandshake },
  { path: "/data-request", key: "hospital.data-request", icon: FileText },
  { path: "/accessibility", key: "hospital.accessibility", icon: Accessibility },
];

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  return infoMeta("hospital.legal", locale, "/legal");
}

/** /legal: one page that lists every policy and notice, as plain rows with thin lines (no boxes). */
export default async function LegalPage({ params }: Params) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [tc, page, crumb, docs] = await Promise.all([
    getTranslations("common"),
    loadPage("hospital.legal"),
    groupCrumb(locale, "legal"),
    Promise.all(DOCS.map(async (d) => ({ ...d, page: await loadPage(d.key) }))),
  ]);
  const head = headOf(page, locale);
  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, crumb]} title={head.title} summary={head.summary} />
      <Band>
        <ul className="max-w-4xl border-t border-line" data-testid="legal-docs">
          {docs.map(({ path, icon: Icon, page: p }) => {
            const h = headOf(p, locale);
            return (
              <li key={path} className="border-b border-line">
                <Link prefetch={false} href={`/${locale}${path}`} className="group grid grid-cols-[2.75rem_minmax(0,1fr)_auto] items-center gap-4 py-5" data-doc={path}>
                  <span className="flex size-11 items-center justify-center rounded-full bg-soft text-navy transition-colors group-hover:bg-navy group-hover:text-white" aria-hidden>
                    <Icon className="size-5" strokeWidth={1.75} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-h3 font-bold text-ink group-hover:text-navy group-hover:underline">{h.title}</span>
                    <span className="mt-0.5 block text-body text-muted-foreground">{h.summary}</span>
                    <span className="mt-1 block text-small text-muted-foreground">{tc("lastUpdated", { time: stamp(p.updatedAt, locale) })}</span>
                  </span>
                  <ChevronRight className="size-5 text-navy transition-transform group-hover:translate-x-0.5" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      </Band>
    </>
  );
}
