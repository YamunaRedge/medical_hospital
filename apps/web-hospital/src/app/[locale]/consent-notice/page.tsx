import { getTranslations } from "next-intl/server";
import { infoRoute } from "@/components/info-route";
import { Band, Panel } from "@/components/sections";
import { get } from "@/lib/api";

export const revalidate = 60;
interface Notice {
  purpose: string;
  textVersion: string;
  te: string;
  en: string;
}

/** The exact consent texts the API records against (purpose + version), in both languages. */
const r = infoRoute({
  key: "hospital.consent",
  path: "/consent-notice",
  group: "legal",
  extra: async (_p, locale) => {
    const [t, notices] = await Promise.all([getTranslations({ locale, namespace: "info" }), get<{ items: Notice[] }>("/v1/public/consent-notices", { tags: ["consent"] }).then((x) => x.items)]);
    return (
      <Band tone="soft">
        <Panel className="p-0 md:p-0">
          <ul className="divide-y divide-line" data-testid="consent-texts">
            {notices.map((n) => (
              <li key={`${n.purpose}-${n.textVersion}`} className="two-col px-6 py-5">
                <div>
                  <p className="text-body font-semibold text-ink">{t.has(`purposes.${n.purpose}`) ? t(`purposes.${n.purpose}` as never) : n.purpose}</p>
                  <p className="text-small text-muted-foreground">{t("consentVersion", { version: n.textVersion })}</p>
                </div>
                <p className="min-w-0 text-body">{locale === "en" ? n.en : n.te}</p>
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
