import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BookButton } from "@/components/actions";
import { Band, PageHead, Photo } from "@/components/sections";
import { get } from "@/lib/api";
import { filterDoctors, listDoctors, opdToday, weekdaysByDoctor, type DoctorFilters } from "@/lib/doctors";
import { rupees, span, tx } from "@/lib/format";
import type { Department } from "@/lib/types";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "doctors" });
  return { title: t("title"), description: t("summary"), alternates: { canonical: `/${locale}/doctors`, languages: { te: "/te/doctors", en: "/en/doctors" } } };
}

const SEL = "h-12 w-full rounded-base border border-line bg-white px-3 text-body";

export default async function Doctors({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<DoctorFilters> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const f = await searchParams;
  const [t, tc, ta, tn] = await Promise.all([getTranslations("doctors"), getTranslations("common"), getTranslations("actions"), getTranslations("nav")]);
  const [doctors, opd, departments] = await Promise.all([listDoctors(), opdToday(), get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((r) => r.items)]);
  const inOpd = new Map(opd.filter((o) => !o.onLeave).map((o) => [o.doctor.id, o]));
  const weekdays = f.weekday ? await weekdaysByDoctor(doctors) : new Map<string, Set<number>>();
  const rows = filterDoctors(doctors, f, { todayIds: new Set(inOpd.keys()), weekdays });
  const wd = tc.raw("weekdays") as string[];
  const langs = t.raw("langs") as Record<string, string>;
  const h = (p: string) => `/${locale}${p}`;

  return (
    <>
      <PageHead crumbs={[{ label: tc("breadcrumbHome"), href: h("") }, { label: tn("doctors") }]} title={t("title")} summary={t("summary")} />
      <Band className="pt-8">
        <div className="grid gap-8 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* Filters: a plain GET form (works without JavaScript; the URL can be shared). */}
          <form method="get" className="space-y-4 self-start rounded-panel bg-white p-5 ring-1 ring-line lg:sticky lg:top-24" aria-label={t("apply")}>
            <div className="space-y-1.5">
              <label htmlFor="f-q" className="text-small font-semibold">
                {t("searchLabel")}
              </label>
              <input id="f-q" name="q" type="search" defaultValue={f.q} placeholder={t("searchPlaceholder")} className={SEL} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="f-dept" className="text-small font-semibold">
                {t("department")}
              </label>
              <select id="f-dept" name="department" defaultValue={f.department ?? ""} className={SEL}>
                <option value="">{t("allDepartments")}</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.slug}>
                    {tx(d, "name", locale)}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="f-gender" className="text-small font-semibold">
                  {t("gender")}
                </label>
                <select id="f-gender" name="gender" defaultValue={f.gender ?? ""} className={SEL}>
                  <option value="">{t("any")}</option>
                  <option value="female">{t("female")}</option>
                  <option value="male">{t("male")}</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="f-lang" className="text-small font-semibold">
                  {t("language")}
                </label>
                <select id="f-lang" name="language" defaultValue={f.language ?? ""} className={SEL}>
                  <option value="">{t("any")}</option>
                  {Object.entries(langs).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="f-day" className="text-small font-semibold">
                  {t("weekday")}
                </label>
                <select id="f-day" name="weekday" defaultValue={f.weekday ?? ""} className={SEL}>
                  <option value="">{t("anyDay")}</option>
                  {wd.map((w, i) => (
                    <option key={w} value={i}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="f-exp" className="text-small font-semibold">
                  {t("experience")}
                </label>
                <select id="f-exp" name="experience" defaultValue={f.experience ?? ""} className={SEL}>
                  <option value="">{t("anyExperience")}</option>
                  {[5, 10, 20].map((n) => (
                    <option key={n} value={n}>
                      {t("yearsPlus", { count: n })}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <label className="flex min-h-12 items-center gap-3 text-body">
              <input type="checkbox" name="today" value="1" defaultChecked={f.today === "1"} className="size-5 accent-navy" />
              {t("availableToday")}
            </label>
            <div className="space-y-1.5">
              <label htmlFor="f-sort" className="text-small font-semibold">
                {t("sort")}
              </label>
              <select id="f-sort" name="sort" defaultValue={f.sort ?? ""} className={SEL}>
                <option value="">{t("sortDefault")}</option>
                <option value="experience">{t("sortExperience")}</option>
                <option value="name">{t("sortName")}</option>
                <option value="fee">{t("sortFee")}</option>
              </select>
            </div>
            <div className="flex gap-3">
              <button type="submit" className="inline-flex h-12 flex-1 items-center justify-center rounded-base bg-navy px-4 text-body font-semibold text-white hover:bg-navy-deep">
                {t("apply")}
              </button>
              <Link prefetch={false} href={h("/doctors")} className="inline-flex h-12 items-center justify-center rounded-base border border-line px-4 text-body text-navy hover:bg-soft">
                {ta("clear")}
              </Link>
            </div>
          </form>

          <div className="min-w-0">
            <p className="text-body font-semibold text-muted-foreground" role="status">
              {t("results", { count: rows.length })}
            </p>
            {rows.length === 0 ? (
              <p className="mt-4 rounded-panel bg-white p-8 text-body ring-1 ring-line">{t("noResults")}</p>
            ) : (
              <div className="mt-4 overflow-hidden rounded-panel bg-white ring-1 ring-line">
                <div className="hidden grid-cols-[72px_minmax(0,1fr)_var(--width-time)_var(--width-price)_96px] items-center gap-4 border-b border-line bg-soft/60 px-5 py-3 text-small font-semibold text-muted-foreground md:grid" data-row>
                  <span />
                  <span>{t("colDoctor")}</span>
                  <span>{t("colToday")}</span>
                  <span className="text-right">{t("colFee")}</span>
                  <span />
                </div>
                <ul data-list="doctor-rows">
                  {rows.map((d) => {
                    const o = inOpd.get(d.id);
                    const dep = d.departments.find((x) => x.primary) ?? d.departments[0];
                    return (
                      <li key={d.id} className="grid grid-cols-[72px_minmax(0,1fr)] items-center gap-4 border-b border-line px-5 py-4 last:border-0 md:grid-cols-[72px_minmax(0,1fr)_var(--width-time)_var(--width-price)_96px]" data-row>
                        <Photo media={d.photoMedia} locale={locale} sizes="72px" className="size-[72px] rounded-full bg-soft" />
                        <div className="min-w-0">
                          <Link prefetch={false} href={h(`/doctors/${d.slug}`)} className="block truncate text-body font-semibold text-ink hover:text-navy hover:underline">
                            {tx(d, "name", locale)}
                          </Link>
                          <p className="truncate text-small text-muted-foreground">
                            {tx(d, "designation", locale)} · {dep ? tx(dep, "name", locale) : ""}
                          </p>
                          <p className="truncate text-small text-muted-foreground">
                            {tx(d, "qualifications", locale)} · {tc("years", { count: d.experienceYears })}
                          </p>
                        </div>
                        <p className={`col-start-2 text-small font-medium md:col-start-auto ${o ? "text-whatsapp" : "text-muted-foreground"}`}>{o ? span(o.startMinute, o.endMinute, locale) : tc("notToday")}</p>
                        <p className="col-start-2 text-body font-semibold text-ink md:col-start-auto md:text-right">{rupees(d.consultationFeePaise)}</p>
                        <BookButton label={ta("bookShort")} detail={{ doctorId: d.id, departmentId: dep?.id }} className="col-start-2 w-24 min-w-0 md:col-start-auto" />
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>
      </Band>
    </>
  );
}
