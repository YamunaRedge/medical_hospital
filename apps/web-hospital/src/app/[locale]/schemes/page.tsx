import Link from "next/link";
import { ChevronRight, Phone } from "lucide-react";
import { infoRoute } from "@/components/info-route";
import { Band, Panel } from "@/components/sections";
import { get } from "@/lib/api";
import { tel, tx } from "@/lib/format";
import { schemeHref } from "@/lib/links";
import type { Scheme } from "@/lib/types";

export const revalidate = 60;

const r = infoRoute({
  key: "hospital.schemes",
  path: "/schemes",
  group: "patientInfo",
  extra: async (_p, locale) => {
    const schemes = (await get<{ items: Scheme[] }>("/v1/public/schemes", { tags: ["schemes"] })).items;
    return (
      <Band tone="soft">
        <Panel className="p-0 md:p-0">
          <ul className="divide-y divide-line" data-list="scheme-rows">
            {schemes.map((s) => (
              <li key={s.id} className="grid gap-2 px-6 py-4 md:grid-cols-[minmax(0,1fr)_200px_24px] md:items-center md:gap-4" data-row>
                <Link prefetch={false} href={schemeHref(locale, s.slug)} className="min-w-0 hover:text-navy">
                  <span className="block truncate text-body font-semibold text-ink hover:underline">{tx(s, "name", locale)}</span>
                  <span className="block text-small text-muted-foreground">{tx(s, "summary", locale)}</span>
                </Link>
                {s.helpdeskPhone ? (
                  <a href={tel(s.helpdeskPhone)} className="inline-flex items-center gap-1 text-small font-semibold text-navy hover:underline">
                    <Phone className="size-4" aria-hidden />
                    {s.helpdeskPhone}
                  </a>
                ) : (
                  <span />
                )}
                <ChevronRight className="hidden size-5 text-navy md:block" aria-hidden />
              </li>
            ))}
          </ul>
        </Panel>
      </Band>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
