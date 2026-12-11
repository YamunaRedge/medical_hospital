import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { infoRoute } from "@/components/info-route";
import { Band } from "@/components/sections";
import { get } from "@/lib/api";
import { day, tx } from "@/lib/format";
import type { Job } from "@/lib/jobs";
import { CAREERS_LIVE } from "@/lib/routes";

export const revalidate = 60;

const r = infoRoute({
  key: "hospital.careers",
  path: "/careers",
  group: "about",
  extra: async (_p, locale) => {
    const [t, jobs] = await Promise.all([getTranslations({ locale, namespace: "careers" }), get<{ items: Job[] }>("/v1/public/jobs", { tags: ["jobs"] }).then((x) => x.items)]);
    return (
      <Band tone="soft" labelledBy="h-jobs">
        <h2 id="h-jobs" className="text-h2 font-bold text-ink">
          {t("openings", { count: jobs.reduce((a, j) => a + j.openings, 0) })}
        </h2>
        {jobs.length ? (
          <ul className="mt-6 divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="job-rows">
            {jobs.map((j) => (
              <li key={j.id}>
                <Link prefetch={false} href={`/${locale}/careers/${j.slug}`} className="grid min-h-16 gap-1 px-6 py-4 hover:bg-soft md:grid-cols-[minmax(0,1fr)_var(--width-chip)_var(--width-time)_24px] md:items-center md:gap-4" data-row>
                  <span className="min-w-0">
                    <span className="block truncate text-body font-semibold text-ink">{tx(j, "title", locale)}</span>
                    <span className="block truncate text-small text-muted-foreground">
                      {tx(j, "department", locale)} · {tx(j, "location", locale)}
                    </span>
                  </span>
                  <span className="text-small font-medium text-navy">{t(`type.${j.employmentType}`)}</span>
                  <span className="text-small text-muted-foreground md:text-right">{j.closesAt ? t("closes", { date: day(j.closesAt, locale) }) : ""}</span>
                  <ChevronRight className="hidden size-5 text-navy md:block" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6 rounded-base bg-white p-4 text-body">{t("none")}</p>
        )}
      </Band>
    );
  },
});
type Props = Parameters<typeof r.Page>[0];
export const generateMetadata = (p: Props) => (CAREERS_LIVE ? r.generateMetadata(p) : notFound());
export default function CareersPage(p: Props) {
  if (!CAREERS_LIVE) notFound();
  return r.Page(p);
}
