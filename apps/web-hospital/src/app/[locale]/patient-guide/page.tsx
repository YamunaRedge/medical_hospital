import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CheckCircle2, ChevronDown } from "lucide-react";
import { FaqList } from "@/components/faq-list";
import { groupCrumb } from "@/components/info-route";
import { Band, PageHead } from "@/components/sections";
import { get } from "@/lib/api";
import { tx } from "@/lib/format";
import { headOf, infoMeta, loadPage, sectionsOf } from "@/lib/pages";
import type { Faq } from "@/lib/types";

export const revalidate = 60;
type Params = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { locale } = await params;
  return infoMeta("hospital.patient-guide", locale, "/patient-guide");
}

/**
 * Patient guide: the "Your OPD visit in 5 steps" strip, then every section of the visit (admin-editable
 * text blocks of page `hospital.patient-guide`) and the general FAQs. Desktop: a sticky table of contents
 * on the left. Phones: a collapsible "On this page" above the text.
 */
export default async function PatientGuidePage({ params }: Params) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, page, crumb, faqs] = await Promise.all([
    getTranslations("features"),
    getTranslations("common"),
    loadPage("hospital.patient-guide"),
    groupCrumb(locale, "patientInfo"),
    get<{ items: Faq[] }>("/v1/public/faqs", { params: { query: { scope: "general" } }, tags: ["faqs"] }).then((r) => {
      // One of each question: the MOCK set repeats questions with a "(group, n)" suffix.
      const seen = new Set<string>();
      return r.items.filter((f) => !/\([a-z]+, \d+\)$/i.test(f.questionEn) && !seen.has(f.questionEn) && !!seen.add(f.questionEn)).slice(0, 8);
    }),
  ]);
  const head = headOf(page, locale);
  const all = sectionsOf(page, locale);
  const steps = all.find((s) => s.id === "steps");
  const sections = all.filter((s) => s.id !== "steps");
  const toc = [...sections.map((s) => ({ id: s.id, label: s.heading })), ...(faqs.length ? [{ id: "faqs", label: t("guideFaqs") }] : [])];
  const tocList = (
    <ol className="space-y-1">
      {toc.map((x, i) => (
        <li key={x.id}>
          <a href={`#${x.id}`} className="flex min-h-10 items-center gap-3 rounded-base px-2 text-body text-ink hover:bg-soft hover:text-navy">
            <span className="w-5 text-small font-semibold text-muted-foreground">{i + 1}</span>
            {x.label}
          </a>
        </li>
      ))}
    </ol>
  );

  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: `/${locale}` }, crumb, { label: head.title }]} title={head.title} summary={head.summary} />

      {/* Your OPD visit in 5 steps: numbered circles on one connecting line (stacked on phones). */}
      {steps ? (
        <Band tone="soft" labelledBy="steps">
          <h2 id="steps" className="text-h3 font-bold text-ink">
            {steps.heading}
          </h2>
          <ol className="relative mt-6 grid gap-5 md:grid-cols-5 md:gap-4" data-testid="guide-steps">
            <span className="absolute left-5 top-5 hidden h-0.5 w-[calc(100%-2.5rem)] bg-navy/20 md:block" aria-hidden />
            {steps.items.map((s, i) => (
              <li key={s} className="relative flex items-start gap-4 md:flex-col md:items-center md:text-center">
                <span className="relative z-10 flex size-10 shrink-0 items-center justify-center rounded-full bg-navy text-body font-bold text-white ring-4 ring-soft">{i + 1}</span>
                <span className="pt-2 text-body font-medium text-ink md:pt-0">{s}</span>
              </li>
            ))}
          </ol>
        </Band>
      ) : null}

      <Band>
        <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)] lg:gap-12">
          <aside className="hidden lg:block">
            <nav aria-label={t("guideToc")} className="sticky top-24">
              <p className="mb-2 px-2 text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("guideToc")}</p>
              {tocList}
            </nav>
          </aside>
          <div className="min-w-0">
            <details className="group mb-6 border-y border-line lg:hidden" data-testid="guide-toc-mobile">
              <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between text-body font-semibold text-navy [&::-webkit-details-marker]:hidden">
                {t("guideToc")}
                <ChevronDown className="size-5 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <nav aria-label={t("guideToc")} className="pb-3">
                {tocList}
              </nav>
            </details>
            <div className="space-y-10">
              {sections.map((s) => (
                <section key={s.id} id={s.id} aria-labelledby={`h-${s.id}`} className="scroll-mt-24" data-guide-section>
                  <h2 id={`h-${s.id}`} className="text-h2 font-bold text-ink">
                    {s.heading}
                  </h2>
                  {s.items.length ? (
                    <ul className="mt-4 border-t border-line">
                      {s.items.map((x) => (
                        <li key={x} className="flex gap-3 border-b border-line py-3 text-body text-ink">
                          <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-navy" aria-hidden />
                          {x}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    s.paragraphs.map((p) => (
                      <p key={p} className="mt-3 text-body text-muted-foreground">
                        {p}
                      </p>
                    ))
                  )}
                </section>
              ))}
              {faqs.length ? (
                <section id="faqs" aria-labelledby="h-faqs" className="scroll-mt-24">
                  <h2 id="h-faqs" className="text-h2 font-bold text-ink">
                    {t("guideFaqs")}
                  </h2>
                  <div className="mt-2">
                    <FaqList items={faqs.map((f) => ({ id: f.id, q: tx(f, "question", locale), a: tx(f, "answer", locale) }))} />
                  </div>
                  <Link prefetch={false} href={`/${locale}/faqs`} className="mt-3 inline-flex min-h-11 items-center font-semibold text-navy underline-offset-4 hover:underline">
                    {tc("faqs")} →
                  </Link>
                </section>
              ) : null}
            </div>
          </div>
        </div>
      </Band>
    </>
  );
}
