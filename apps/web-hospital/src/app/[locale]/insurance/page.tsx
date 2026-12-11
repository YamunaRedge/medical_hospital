import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { infoRoute } from "@/components/info-route";
import { Band, Panel } from "@/components/sections";
import { get } from "@/lib/api";
import { tx } from "@/lib/format";
import { schemeHref } from "@/lib/links";
import type { Scheme } from "@/lib/types";

export const revalidate = 60;
interface Insurer {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
}

const r = infoRoute({
  key: "hospital.insurance",
  path: "/insurance",
  group: "patientInfo",
  extra: async (_p, locale) => {
    const [tp, ti, insurers, schemes] = await Promise.all([
      getTranslations({ locale, namespace: "pages" }),
      getTranslations({ locale, namespace: "info" }),
      get<{ items: Insurer[] }>("/v1/public/insurers", { tags: ["insurers"] }).then((x) => x.items),
      get<{ items: Scheme[] }>("/v1/public/schemes", { tags: ["schemes"] }).then((x) => x.items),
    ]);
    return (
      <Band tone="soft">
        <div className="grid gap-8 lg:grid-cols-2">
          <section aria-labelledby="h-ins">
            <h2 id="h-ins" className="text-h2 font-bold text-ink">
              {ti("insurers", { count: insurers.length })}
            </h2>
            <ul className="mt-4 grid grid-cols-2 border-l border-t border-line bg-white">
              {insurers.map((i) => (
                <li key={i.id} className="flex min-h-16 items-center justify-center border-b border-r border-line px-3 text-center text-small font-semibold text-navy">
                  {tx(i, "name", locale)}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="h-sch">
            <h2 id="h-sch" className="text-h2 font-bold text-ink">
              {ti("schemesAccepted")}
            </h2>
            <Panel className="mt-4 p-0 md:p-0">
              <ul className="divide-y divide-line">
                {schemes.map((s) => (
                  <li key={s.id}>
                    <Link prefetch={false} href={schemeHref(locale, s.slug)} className="flex min-h-14 items-center justify-between gap-4 px-6 text-body font-medium text-ink hover:bg-soft hover:text-navy">
                      <span className="min-w-0 truncate">{tx(s, "name", locale)}</span>
                      <ChevronRight className="size-5 shrink-0 text-navy" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
            <Link prefetch={false} href={`/${locale}/cost-estimates`} className="mt-4 inline-flex h-12 items-center gap-1 text-body font-semibold text-navy hover:underline">
              {tp("estimates")}
              <ChevronRight className="size-4" aria-hidden />
            </Link>
          </section>
        </div>
      </Band>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
