import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Clock, Utensils } from "lucide-react";
import { CallButton, WhatsAppButton } from "@/components/actions";
import { Band, Disclaimer, NextStep, PageHead, Panel, Photo, Updated } from "@/components/sections";
import { ApiNotFound, get } from "@/lib/api";
import { rupees, stamp, tel, tx, wa } from "@/lib/format";
import { contactOf } from "@/lib/site";
import type { Package } from "@/lib/types";

export const revalidate = 60;
type Item = { id: string; groupTe: string; groupEn: string; labelTe: string; labelEn: string; labTest: { id: string; slug: string; code: string; nameTe?: string; nameEn?: string } | null };
type Detail = Package & { items: Item[] };

async function load(slug: string): Promise<Detail> {
  try {
    return await get<Detail>(`/v1/public/packages/${slug}` as "/v1/public/packages/{slug}", { tags: ["packages"] });
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string; slug: string }> }): Promise<Metadata> {
  const { locale, slug } = await params;
  const p = await load(slug);
  return { title: tx(p, "name", locale), description: tx(p, "summary", locale), alternates: { canonical: `/${locale}/packages/${slug}`, languages: { te: `/te/packages/${slug}`, en: `/en/packages/${slug}` } } };
}

export default async function PackagePage({ params }: { params: Promise<{ locale: string; slug: string }> }) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, tc, ta, tn] = await Promise.all([getTranslations("packages"), getTranslations("common"), getTranslations("actions"), getTranslations("nav")]);
  const [p, { contact }] = await Promise.all([load(slug), contactOf(locale)]);
  const groups = new Map<string, Item[]>();
  for (const i of p.items) groups.set(tx(i, "group", locale), [...(groups.get(tx(i, "group", locale)) ?? []), i]);
  const h = (x: string) => `/${locale}${x}`;
  const name = tx(p, "name", locale);
  const save = p.mrpPaise && p.mrpPaise > p.pricePaise ? p.mrpPaise - p.pricePaise : 0;
  const steps = tx(p, "steps", locale).split("\n").map((s) => s.replace(/^\d+\.\s*/, "")).filter(Boolean);

  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: h("") }, { label: tn("packages"), href: h("/packages") }, { label: name }]} title={name} summary={tx(p, "summary", locale)} />
      <Band className="pt-8">
        <div className="two-col">
          <div className="space-y-5">
            <div className="relative aspect-[4/3] overflow-hidden rounded-panel bg-navy-hero">
              <Photo media={p.heroMedia} locale={locale} sizes="400px" priority className="absolute inset-0" />
            </div>
            <Panel className="space-y-4">
              <div className="flex items-end justify-between gap-4">
                <div>
                  <p className="text-small text-muted-foreground">{t("price")}</p>
                  <p className="text-display font-bold leading-none text-navy">{rupees(p.pricePaise)}</p>
                </div>
                {save ? (
                  <div className="text-right">
                    <p className="text-small text-muted-foreground line-through">{rupees(p.mrpPaise)}</p>
                    <p className="text-small font-semibold text-whatsapp">{t("save", { amount: rupees(save) })}</p>
                  </div>
                ) : null}
              </div>
              <Updated label={tc("lastUpdated", { time: stamp(p.updatedAt, locale) })} />
              <dl className="grid grid-cols-2 gap-3 border-t border-line pt-4">
                <div className="rounded-base bg-soft p-3">
                  <dt className="flex items-center gap-1.5 text-small text-muted-foreground">
                    <Utensils className="size-4" aria-hidden />
                    {t("fasting")}
                  </dt>
                  <dd className="mt-1 font-semibold">{p.fastingHours ? t("fastingHours", { hours: p.fastingHours }) : t("noFasting")}</dd>
                </div>
                <div className="rounded-base bg-soft p-3">
                  <dt className="flex items-center gap-1.5 text-small text-muted-foreground">
                    <Clock className="size-4" aria-hidden />
                    {t("report")}
                  </dt>
                  <dd className="mt-1 font-semibold">{p.reportHours ? t("reportHours", { hours: p.reportHours }) : "-"}</dd>
                </div>
              </dl>
              <div className="grid gap-3">
                {/* The Book Test store (cart, slot, payment) arrives with milestone 6; until then the lab books by phone or WhatsApp. */}
                <WhatsAppButton label={t("bookTest")} href={wa(contact.whatsapp, `${t("bookTest")}: ${p.nameEn}`)} className="w-full" />
                <CallButton label={ta("call")} href={tel(contact.reception)} t="primary" className="w-full border border-navy bg-white text-navy hover:bg-soft" />
              </div>
            </Panel>
          </div>
          <div className="min-w-0 space-y-8">
            {tx(p, "whoFor", locale) ? (
              <section aria-labelledby="h-who" className="border-t-2 border-navy pt-4">
                <h2 id="h-who" className="text-h3 font-bold">
                  {t("whoFor")}
                </h2>
                <p className="mt-2 text-body">{tx(p, "whoFor", locale)}</p>
              </section>
            ) : null}
            {steps.length ? (
              <section aria-labelledby="h-steps">
                <h2 id="h-steps" className="text-h3 font-bold">
                  {t("steps")}
                </h2>
                <ol className="d-steps d-steps-vertical mt-3 md:d-steps-horizontal md:w-full">
                  {steps.map((s) => (
                    <li key={s} className="d-step d-step-primary text-left text-body">
                      {s}
                    </li>
                  ))}
                </ol>
              </section>
            ) : null}
            <section aria-labelledby="h-tests">
              <h2 id="h-tests" className="text-h2 font-bold">
                {t("included")} <span className="text-body font-medium text-muted-foreground">({t("tests", { count: p.items.length })})</span>
              </h2>
              <div className="mt-4 grid gap-6 md:grid-cols-2">
                {[...groups].map(([g, items]) => (
                  <div key={g} className="rounded-panel bg-white ring-1 ring-line">
                    <p className="border-b border-line px-5 py-3 text-small font-semibold uppercase tracking-wide text-muted-foreground">{g}</p>
                    <ul className="divide-y divide-line">
                      {items.map((i) => (
                        <li key={i.labTest?.id ?? i.id} className="flex min-h-12 items-center justify-between gap-3 px-5 py-2 text-body">
                          <span className="min-w-0 truncate">{i.labTest ? tx(i.labTest, "name", locale) : tx(i, "label", locale)}</span>
                          <span className="shrink-0 text-small text-muted-foreground">{i.labTest?.code ?? ""}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </Band>
      <NextStep title={tc("nextStep")}>
        <WhatsAppButton label={t("bookTest")} href={wa(contact.whatsapp, `${t("bookTest")}: ${p.nameEn}`)} />
        <CallButton label={ta("call")} href={tel(contact.reception)} />
      </NextStep>
      <Disclaimer text={tc("disclaimer")} />
    </>
  );
}
