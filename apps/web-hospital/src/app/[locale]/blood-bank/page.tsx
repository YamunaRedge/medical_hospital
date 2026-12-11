import { getTranslations } from "next-intl/server";
import { cn } from "@nmh/ui/lib/utils";
import { BloodRequestForm, DonorForm } from "@/components/client/forms";
import { infoRoute } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { Band, Panel } from "@/components/sections";
import { get } from "@/lib/api";
import { groupLabel, stamp } from "@/lib/format";

export const revalidate = 60;
const LOW = 5;

const r = infoRoute({
  key: "hospital.blood-bank",
  path: "/blood-bank",
  group: "patientInfo",
  extra: async (_p, locale) => {
    const [t, stock] = await Promise.all([getTranslations({ locale, namespace: "blood" }), get<{ items: { group: string; units: number; updatedAt: string }[] }>("/v1/bloodbank/stock", { tags: ["bloodbank"], revalidate: 60 }).then((x) => x.items)]);
    const latest = stock.reduce<string | null>((a, s) => (!a || s.updatedAt > a ? s.updatedAt : a), null);
    return (
      <>
        <Band tone="soft" labelledBy="h-stock">
          <h2 id="h-stock" className="text-h2 font-bold text-ink">
            {t("stock")}
          </h2>
          {/* Status uses words and colour, never colour alone (10.2 #11). */}
          <ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4" data-testid="blood-stock">
            {stock.map((s) => (
              <li key={s.group} className="rounded-panel bg-white p-5 ring-1 ring-line">
                <p className="text-h2 font-bold text-navy">{groupLabel(s.group)}</p>
                <p className={cn("mt-1 text-body font-semibold", s.units === 0 ? "text-red" : s.units < LOW ? "text-navy" : "text-whatsapp")}>{s.units === 0 ? t("none") : `${t("units", { count: s.units })}${s.units < LOW ? ` · ${t("low")}` : ""}`}</p>
              </li>
            ))}
          </ul>
          {latest ? <p className="mt-3 text-small text-muted-foreground">{t("updated", { time: stamp(latest, locale) })}</p> : null}
        </Band>
        <Band>
          <div className="grid gap-8 lg:grid-cols-2">
            <Panel className="min-w-0">
              <IntlScope ns={["blood", "forms"]}>
                <BloodRequestForm />
              </IntlScope>
            </Panel>
            <Panel className="min-w-0">
              <IntlScope ns={["blood", "forms"]}>
                <DonorForm />
              </IntlScope>
            </Panel>
          </div>
        </Band>
      </>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
