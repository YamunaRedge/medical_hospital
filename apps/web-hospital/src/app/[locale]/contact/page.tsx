import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MapPin, Phone } from "lucide-react";
import { CallButton, DirectionsButton, WhatsAppButton } from "@/components/actions";
import { CallbackForm } from "@/components/client/forms";
import { infoRoute } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { Band, Panel } from "@/components/sections";
import { get } from "@/lib/api";
import { lt, tel, tx, wa } from "@/lib/format";
import { contactOf } from "@/lib/site";
import type { Department } from "@/lib/types";

export const revalidate = 60;

const r = infoRoute({
  key: "hospital.contact",
  path: "/contact",
  group: "about",
  actions: async (locale) => {
    const [ta, tu, { contact }] = await Promise.all([getTranslations({ locale, namespace: "actions" }), getTranslations({ locale, namespace: "util" }), contactOf(locale)]);
    return (
      <>
        <CallButton label={contact.reception} href={tel(contact.reception)} t="primary" />
        <WhatsAppButton label={tu("whatsapp")} href={wa(contact.whatsapp)} />
        <DirectionsButton label={ta("directions")} href={contact.mapsUrl} t="outline" className="text-navy" />
      </>
    );
  },
  extra: async (_p, locale) => {
    const [t, tn, { contact, settings }, departments] = await Promise.all([
      getTranslations({ locale, namespace: "info" }),
      getTranslations({ locale, namespace: "nav" }),
      contactOf(locale),
      get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((x) => x.items),
    ]);
    const lines = [
      [tn("emergency"), contact.emergency],
      [tn("ambulanceRequest"), contact.ambulance],
      [t("helpdesk"), contact.reception],
    ] as const;
    return (
      <>
        <Band>
          <div className="two-col">
            <Panel className="space-y-5 self-start">
              <div>
                <p className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("address")}</p>
                <p className="mt-1 text-body font-semibold text-ink">{lt(settings.address, locale)}</p>
              </div>
              <div>
                <p className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{t("landmarks")}</p>
                <ul className="mt-2 space-y-2">
                  {(settings.landmarks ?? []).map((l) => (
                    <li key={l.en} className="flex gap-2 text-body">
                      <MapPin className="mt-1 size-4 shrink-0 text-navy" aria-hidden />
                      {lt(l, locale)}
                    </li>
                  ))}
                </ul>
              </div>
              <dl className="divide-y divide-line border-t border-line">
                {lines.map(([k, v]) => (
                  <div key={k} className="flex items-center justify-between gap-4 py-3">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd>
                      <a href={tel(v)} className="inline-flex items-center gap-1 font-semibold text-navy hover:underline">
                        <Phone className="size-4" aria-hidden />
                        {v}
                      </a>
                    </dd>
                  </div>
                ))}
              </dl>
            </Panel>
            <Panel className="min-w-0">
              <IntlScope ns={["forms"]}>
                <CallbackForm kind="contact" />
              </IntlScope>
            </Panel>
          </div>
        </Band>
        <Band tone="soft" labelledBy="h-dept-phones">
          <h2 id="h-dept-phones" className="text-h2 font-bold text-ink">
            {t("departmentPhones")}
          </h2>
          <div className="mt-6 rounded-panel bg-white ring-1 ring-line">
            <ul className="grid divide-y divide-line md:grid-cols-2 md:divide-y-0" data-list="dept-phones">
              {/* Fixed phone column (numbers differ in length, e.g. the reception fallback), stacked on narrow phones. */}
              {departments.map((d) => (
                <li key={d.id} className="grid min-h-14 grid-cols-1 items-center gap-x-4 gap-y-0.5 border-line px-6 py-2 sm:grid-cols-[minmax(0,1fr)_11rem] md:border-b" data-row>
                  <Link prefetch={false} href={`/${locale}/departments/${d.slug}`} className="truncate text-body font-medium text-ink hover:text-navy hover:underline">
                    {tx(d, "name", locale)}
                  </Link>
                  <a href={tel(d.opdPhone ?? contact.reception)} className="whitespace-nowrap text-small font-semibold text-navy hover:underline sm:text-right">
                    {d.opdPhone ?? contact.reception}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </Band>
      </>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
