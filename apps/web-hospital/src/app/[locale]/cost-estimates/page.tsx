import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { CallbackForm } from "@/components/client/forms";
import { infoRoute } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { Band, Panel } from "@/components/sections";
import { get } from "@/lib/api";
import { rupees, tx } from "@/lib/format";
import type { Department, Service } from "@/lib/types";

export const revalidate = 60;

/** Price ranges from the catalogue (MOCK, marked "estimate"), grouped by department, and the estimate request. */
const r = infoRoute({
  key: "hospital.estimates",
  path: "/cost-estimates",
  group: "patientInfo",
  clinical: true,
  extra: async (_p, locale) => {
    const [ts, services, departments] = await Promise.all([
      getTranslations({ locale, namespace: "services" }),
      get<{ items: Service[] }>("/v1/public/services", { tags: ["services"] }).then((x) => x.items.filter((s) => s.priceMinPaise)),
      get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((x) => x.items),
    ]);
    const byDept = departments.map((d) => ({ d, rows: services.filter((s) => s.departmentId === d.id) })).filter((g) => g.rows.length);
    return (
      <>
        <Band tone="soft">
          <div className="space-y-8">
            {byDept.map(({ d, rows }) => (
              <section key={d.id} aria-labelledby={`h-est-${d.slug}`}>
                <h2 id={`h-est-${d.slug}`} className="text-h3 font-bold text-ink">
                  {tx(d, "name", locale)}
                </h2>
                <div className="mt-3 rounded-panel bg-white ring-1 ring-line">
                  <div className="grid grid-cols-[minmax(0,1fr)_11rem] sm:grid-cols-[minmax(0,1fr)_13rem] gap-4 border-b border-line px-5 py-2 text-small font-semibold text-muted-foreground" data-row>
                    <span>{ts("title")}</span>
                    <span className="text-right">{ts("price")}</span>
                  </div>
                  <ul data-list={`estimate-${d.slug}`}>
                    {rows.map((s) => (
                      <li key={s.id} className="border-b border-line last:border-0">
                        <Link prefetch={false} href={`/${locale}/services/${s.slug}`} className="grid min-h-14 grid-cols-[minmax(0,1fr)_11rem] sm:grid-cols-[minmax(0,1fr)_13rem] items-center gap-4 px-5 py-2 hover:bg-soft" data-row>
                          <span className="min-w-0 truncate text-body font-medium text-ink">{tx(s, "name", locale)}</span>
                          <span className="text-right text-body font-semibold tabular-nums text-navy">{s.priceMaxPaise ? ts("priceRange", { min: rupees(s.priceMinPaise), max: rupees(s.priceMaxPaise) }) : rupees(s.priceMinPaise)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>
            ))}
            <p className="text-small text-muted-foreground">{ts("priceNote")}</p>
          </div>
        </Band>
        <Band>
          <Panel>
            <IntlScope ns={["forms"]}>
              <CallbackForm kind="estimate" services={services.map((s) => ({ id: s.id, name: tx(s, "name", locale) }))} />
            </IntlScope>
          </Panel>
        </Band>
      </>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
