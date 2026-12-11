import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { cn } from "@nmh/ui/lib/utils";
import { AutoRefresh } from "@/components/auto-refresh";
import { BookButton } from "@/components/actions";
import { Band, PageHead, Updated } from "@/components/sections";
import { opdToday } from "@/lib/doctors";
import { span, stamp, tx } from "@/lib/format";

export const revalidate = 60;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "opd" });
  return { title: t("title"), description: t("summary"), alternates: { canonical: `/${locale}/opd-today`, languages: { te: "/te/opd-today", en: "/en/opd-today" } } };
}

export default async function OpdToday({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ department?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { department } = await searchParams;
  const [t, tc, ta, tn] = await Promise.all([getTranslations("opd"), getTranslations("common"), getTranslations("actions"), getTranslations("nav")]);
  const rows = await opdToday();
  const n = new Date(Date.now() + 5.5 * 3600_000);
  const now = n.getUTCHours() * 60 + n.getUTCMinutes();
  const depts = [...new Map(rows.map((r) => [r.department.id, r.department])).values()].sort((a, b) => tx(a, "name", locale).localeCompare(tx(b, "name", locale)));
  const shown = depts.filter((d) => !department || d.slug === department);
  const status = (r: (typeof rows)[number]): ["leave" | "now" | "later" | "over", string] =>
    r.onLeave ? ["leave", "text-red"] : now >= r.startMinute && now < r.endMinute ? ["now", "text-whatsapp"] : now < r.startMinute ? ["later", "text-navy"] : ["over", "text-muted-foreground"];
  const h = (p: string) => `/${locale}${p}`;
  // One shared grid template for the header and every row (10.5): columns align across departments and languages.
  const grid = "grid grid-cols-[minmax(0,1fr)_var(--width-time)] gap-x-4 gap-y-1 md:grid-cols-[minmax(0,1fr)_var(--width-time)_160px_var(--width-chip)_96px] md:items-center";

  return (
    <>
      <AutoRefresh seconds={60} />
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: h("") }, { label: tn("opdToday") }]} title={t("title")} summary={t("summary")} />
      <Band className="pt-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <form method="get" className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
            <label htmlFor="opd-dept" className="text-small font-semibold">
              {t("filter")}
            </label>
            <select id="opd-dept" name="department" defaultValue={department ?? ""} className="h-12 min-w-0 flex-1 rounded-base border border-line bg-white px-3 text-body sm:flex-none">
              <option value="">{tn("departments")}</option>
              {depts.map((d) => (
                <option key={d.id} value={d.slug}>
                  {tx(d, "name", locale)}
                </option>
              ))}
            </select>
            <button type="submit" className="inline-flex h-12 items-center rounded-base bg-navy px-5 text-body font-semibold text-white">
              {ta("search")}
            </button>
          </form>
          <Updated label={`${tc("lastUpdated", { time: stamp(new Date().toISOString(), locale) })} · ${t("autoRefresh")}`} />
        </div>
        {rows.length === 0 ? (
          <p className="mt-6 rounded-panel bg-white p-8 text-body ring-1 ring-line">{t("none")}</p>
        ) : (
          <div className="mt-6 space-y-6">
            <div className={cn(grid, "hidden px-5 text-small font-semibold text-muted-foreground md:grid")} data-row>
              <span>{tn("doctors")}</span>
              <span>{t("colTime")}</span>
              <span>{t("colRoom")}</span>
              <span>{t("colStatus")}</span>
              <span />
            </div>
            {shown.map((d) => (
              <section key={d.id} aria-labelledby={`opd-${d.slug}`} className="overflow-hidden rounded-panel bg-white ring-1 ring-line">
                <h2 id={`opd-${d.slug}`} className="border-b border-line bg-soft/60 px-5 py-3 text-h3 font-bold">
                  <Link prefetch={false} href={h(`/departments/${d.slug}`)} className="hover:text-navy hover:underline">
                    {tx(d, "name", locale)}
                  </Link>
                </h2>
                <ul data-list="opd-rows">
                  {rows
                    .filter((r) => r.department.id === d.id)
                    .sort((a, b) => a.startMinute - b.startMinute)
                    .map((r) => {
                      const [k, cls] = status(r);
                      return (
                        <li key={`${r.doctor.id}-${r.startMinute}`} className={cn(grid, "border-b border-line px-5 py-3 last:border-0")} data-row>
                          <div className="min-w-0">
                            <Link prefetch={false} href={h(`/doctors/${r.doctor.slug}`)} className="block truncate text-body font-semibold hover:text-navy hover:underline">
                              {tx(r.doctor, "name", locale)}
                            </Link>
                            <p className="truncate text-small text-muted-foreground">{tx(r.doctor, "designation", locale)}</p>
                          </div>
                          <p className="text-body font-medium md:order-none">{span(r.startMinute, r.endMinute, locale)}</p>
                          <p className="truncate text-small text-muted-foreground">
                            {r.room} · {locale === "en" ? r.floorEn : r.floorTe}
                          </p>
                          <p className={cn("text-small font-semibold", cls)}>{t(k)}</p>
                          {k === "leave" || k === "over" ? <span className="hidden md:block" /> : <BookButton label={ta("bookShort")} detail={{ doctorId: r.doctor.id, departmentId: d.id }} className="hidden h-11 w-24 min-w-0 md:inline-flex" />}
                        </li>
                      );
                    })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </Band>
    </>
  );
}
