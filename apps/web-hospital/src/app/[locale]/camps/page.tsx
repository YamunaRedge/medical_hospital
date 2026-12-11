import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CalendarClock, ChevronRight, MapPin } from "lucide-react";
import { infoRoute } from "@/components/info-route";
import { Band, Photo } from "@/components/sections";
import { get } from "@/lib/api";
import { day, tx } from "@/lib/format";
import type { CampRow } from "@/lib/jobs";
import type { Media } from "@/lib/types";

export const revalidate = 60;

const r = infoRoute({
  key: "hospital.camps",
  path: "/camps",
  group: "patientInfo",
  extra: async (_p, locale) => {
    const [t, tc, camps] = await Promise.all([getTranslations({ locale, namespace: "camps" }), getTranslations({ locale, namespace: "common" }), get<{ items: (CampRow & { media: Media | null })[] }>("/v1/public/camps", { tags: ["camps"] }).then((x) => x.items)]);
    return (
      <Band tone="soft" labelledBy="h-camps">
        <h2 id="h-camps" className="text-h2 font-bold text-ink">
          {t("upcoming")}
        </h2>
        {camps.length ? (
          <ul className="mt-6 divide-y divide-line rounded-panel bg-white ring-1 ring-line" data-list="camp-rows">
            {camps.map((c) => (
              <li key={c.id}>
                <Link prefetch={false} href={`/${locale}/camps/${c.slug}`} className="grid gap-4 px-5 py-4 hover:bg-soft sm:grid-cols-[120px_minmax(0,1fr)_24px] sm:items-center" data-row>
                  <Photo media={c.media} locale={locale} sizes="120px" className="hidden aspect-[4/3] w-[120px] rounded-base bg-soft sm:block" />
                  <span className="min-w-0">
                    <span className="block text-body font-semibold text-ink">{tx(c, "title", locale)}</span>
                    <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-small text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock className="size-4 text-navy" aria-hidden />
                        {day(c.startsAt, locale)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="size-4 text-navy" aria-hidden />
                        {tx(c, "venue", locale)}, {tx(c, "town", locale)}
                      </span>
                    </span>
                  </span>
                  <ChevronRight className="hidden size-5 text-navy sm:block" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-6 rounded-base bg-white p-4 text-body">{tc("empty")}</p>
        )}
      </Band>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
