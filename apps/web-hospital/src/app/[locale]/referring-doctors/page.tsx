import { getTranslations } from "next-intl/server";
import { ExternalLink } from "lucide-react";
import { CallbackForm } from "@/components/client/forms";
import { infoRoute } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { Band, Panel } from "@/components/sections";
import { optionalPublicUrl } from "@/lib/deployment-urls";

export const revalidate = 60;
const REFERRER_PORTAL = optionalPublicUrl(process.env.PUBLIC_REFERRER_PORTAL_URL, "PUBLIC_REFERRER_PORTAL_URL", "http://localhost:3107");

const r = infoRoute({
  key: "hospital.referrers",
  path: "/referring-doctors",
  group: "about",
  actions: async (locale) => {
    const t = await getTranslations({ locale, namespace: "info" });
    return REFERRER_PORTAL ? (
      <a href={REFERRER_PORTAL} target="_blank" rel="noopener" className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base bg-navy px-5 text-body font-semibold text-white hover:bg-navy-deep">
        {t("referrerPortal")}
        <ExternalLink className="size-4" aria-hidden />
        <span className="sr-only">{t("opensNewTab")}</span>
      </a>
    ) : null;
  },
  extra: () => (
    <Band tone="soft">
      <Panel>
        <IntlScope ns={["forms"]}>
          <CallbackForm kind="referrer" />
        </IntlScope>
      </Panel>
    </Band>
  ),
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
