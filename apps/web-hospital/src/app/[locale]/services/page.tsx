import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Band, PageHead } from "@/components/sections";
import { ServicesPanel } from "@/components/services-panel";
import { get } from "@/lib/api";
import { rupees, tx } from "@/lib/format";
import type { Department, Service } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "services" });
  return { title: t("title"), description: t("summary"), alternates: { canonical: `/${locale}/services`, languages: { te: "/te/services", en: "/en/services" } } };
}

export default async function Services({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tc, ta, tn] = await Promise.all([getTranslations("services"), getTranslations("common"), getTranslations("actions"), getTranslations("nav")]);
  const [departments, services, categories] = await Promise.all([
    get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((r) => r.items),
    get<{ items: Service[] }>("/v1/public/services", { tags: ["services"] }).then((r) => r.items),
    get<{ items: { id: string; slug: string; nameTe: string; nameEn: string }[] }>("/v1/public/service-categories", { tags: ["services"] }).then((r) => r.items),
  ]);
  const h = (p: string) => `/${locale}${p}`;
  const withServices = departments.filter((d) => services.some((s) => s.departmentId === d.id));

  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: h("") }, { label: tn("services") }]} title={t("title")} summary={t("summary")} />
      <Band className="pt-8">
        <ServicesPanel
          locale={locale}
          labels={{ knowMore: ta("knowMore"), procedures: tn("services"), list: tn("departments") }}
          depts={withServices.map((d) => ({
            id: d.id,
            slug: d.slug,
            name: tx(d, "name", locale),
            summary: tx(d, "overview", locale) || tx(d, "summary", locale),
            media: d.heroMedia,
            services: services.filter((s) => s.departmentId === d.id).map((s) => ({ slug: s.slug, name: tx(s, "name", locale), summary: tx(s, "summary", locale) })),
          }))}
        />
      </Band>
      <Band tone="soft" labelledBy="h-cat">
        <h2 id="h-cat" className="text-h2 font-bold">
          {t("byCategory")}
        </h2>
        <div className="mt-6 grid gap-8 lg:grid-cols-2">
          {categories.map((c) => {
            const list = services.filter((s) => s.categoryId === c.id);
            if (!list.length) return null;
            return (
              <section key={c.id} aria-labelledby={`cat-${c.slug}`} className="rounded-panel bg-white ring-1 ring-line">
                <h3 id={`cat-${c.slug}`} className="flex items-center justify-between border-b border-line px-6 py-4 text-h3 font-bold">
                  {tx(c, "name", locale)}
                  <span className="text-small font-medium text-muted-foreground">{list.length}</span>
                </h3>
                <ul className="max-h-[420px] overflow-y-auto" data-list="service-rows">
                  {list.map((s) => (
                    <li key={s.id} className="border-b border-line last:border-0">
                      <Link prefetch={false} href={h(`/services/${s.slug}`)} className="grid min-h-12 grid-cols-[minmax(0,1fr)_var(--width-price)] items-center gap-4 px-6 py-2 hover:bg-soft" data-row>
                        <span className="truncate text-body">{tx(s, "name", locale)}</span>
                        <span className="text-right text-small font-semibold text-navy">{s.priceMinPaise ? tc("from", { amount: rupees(s.priceMinPaise).slice(1) }) : ""}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </Band>
    </>
  );
}
