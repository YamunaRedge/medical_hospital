import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { BadgeCheck } from "lucide-react";
import { InfoPage } from "@/components/info";
import { groupCrumb } from "@/components/info-route";
import { Band, Panel } from "@/components/sections";
import { get } from "@/lib/api";
import { day, tx } from "@/lib/format";
import { infoMeta, loadPage } from "@/lib/pages";

export const revalidate = 60;
const KEY = "hospital.accreditations";
const PATH = "/accreditations";
interface Accreditation {
  id: string;
  key: string;
  nameTe: string;
  nameEn: string;
  issuerTe: string;
  issuerEn: string;
  validTo: string | null;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  return infoMeta(KEY, (await params).locale, PATH);
}

/** Only accreditations the hospital has CONFIRMED appear; with none, the page says so (none are invented). */
export default async function AccreditationsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [page, crumb, items] = await Promise.all([loadPage(KEY), groupCrumb(locale, "about"), get<{ items: Accreditation[] }>("/v1/public/accreditations", { tags: ["accreditations"] }).then((r) => r.items)]);
  return (
    <InfoPage page={page} locale={locale} path={PATH} crumbs={[crumb]} skip={items.length ? ["empty"] : []}>
      {items.length ? (
        <Band>
          <Panel className="p-0 md:p-0">
            <ul className="divide-y divide-line" data-list="accreditation-rows">
              {items.map((a) => (
                <li key={a.id} className="grid min-h-16 grid-cols-[40px_minmax(0,1fr)_var(--width-time)] items-center gap-4 px-6 py-3" data-row>
                  <BadgeCheck className="size-7 text-navy" aria-hidden />
                  <span className="min-w-0">
                    <span className="block font-semibold text-ink">{tx(a, "name", locale)}</span>
                    <span className="block text-small text-muted-foreground">{tx(a, "issuer", locale)}</span>
                  </span>
                  <span className="text-right text-small text-muted-foreground">{a.validTo ? day(a.validTo, locale) : ""}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </Band>
      ) : null}
    </InfoPage>
  );
}
