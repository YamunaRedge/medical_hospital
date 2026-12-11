import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cn } from "@nmh/ui/lib/utils";
import { Band, PageHead, Photo } from "@/components/sections";
import { get } from "@/lib/api";
import { opdToday } from "@/lib/doctors";
import { tx } from "@/lib/format";
import type { Department, Doctor } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "departments" });
  return { title: t("title"), description: t("summary"), alternates: { canonical: `/${locale}/departments`, languages: { te: "/te/departments", en: "/en/departments" } } };
}

const CATS = ["medical", "surgical", "diagnostic", "emergency", "support"] as const;

export default async function Departments({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ cat?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { cat } = await searchParams;
  const [t, tc, tn] = await Promise.all([getTranslations("departments"), getTranslations("common"), getTranslations("nav")]);
  const [departments, doctors, opd] = await Promise.all([
    get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((r) => r.items),
    get<{ items: Doctor[] }>("/v1/public/doctors", { tags: ["doctors"] }).then((r) => r.items),
    opdToday(),
  ]);
  const present = CATS.filter((c) => departments.some((d) => d.categoryKey === c));
  const shown = departments.filter((d) => !cat || d.categoryKey === cat);
  const open = new Set(opd.filter((o) => !o.onLeave).map((o) => o.department.id));
  const count = (id: string) => doctors.filter((d) => d.departments.some((x) => x.id === id)).length;
  const h = (p: string) => `/${locale}${p}`;

  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: h("") }, { label: tn("departments") }]} title={t("title")} summary={t("summary")} />
      <Band className="pt-8">
        <nav aria-label={t("title")} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {[undefined, ...present].map((c) => (
            <Link
              key={c ?? "all"}
              href={c ? h(`/departments?cat=${c}`) : h("/departments")}
              aria-current={cat === c || (!cat && !c) ? "page" : undefined}
              className={cn("inline-flex h-11 w-chip shrink-0 items-center justify-center rounded-full border text-body", cat === c || (!cat && !c) ? "border-navy bg-navy text-white" : "border-line bg-white text-ink hover:border-navy")}
            >
              {c ? (t.raw("cat") as Record<string, string>)[c] : t("all")}
            </Link>
          ))}
        </nav>
        <ul className="mt-8 grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {shown.map((d, i) => (
            <li key={d.id} className={cn(i === 0 && !cat && "md:col-span-2 xl:row-span-2")}>
              <Link prefetch={false} href={h(`/departments/${d.slug}`)} className="group relative flex h-full min-h-56 flex-col justify-end overflow-hidden rounded-panel bg-navy-hero text-white">
                <Photo media={d.heroMedia} locale={locale} sizes="(min-width:1280px) 33vw, (min-width:768px) 50vw, 100vw" className="absolute inset-0 opacity-70 transition-transform duration-500 group-hover:scale-[1.03]" />
                <div className="absolute inset-0 bg-gradient-to-t from-navy-hero via-navy-hero/50 to-transparent" />
                <div className="relative p-6">
                  <p className="text-small font-medium text-sky">{(t.raw("cat") as Record<string, string>)[d.categoryKey]}</p>
                  <p className="mt-1 text-h3 font-bold">{tx(d, "name", locale)}</p>
                  <p className="mt-1 line-clamp-2 text-small text-white/85">{tx(d, "summary", locale)}</p>
                  <p className="mt-3 flex flex-wrap gap-x-4 text-small text-white/85">
                    <span>{tc("doctorsCount", { count: count(d.id) })}</span>
                    <span className={open.has(d.id) ? "text-[#86efac]" : ""}>{open.has(d.id) ? tc("available") : tc("notToday")}</span>
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </Band>
    </>
  );
}
