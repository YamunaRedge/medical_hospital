import QRCode from "qrcode";
import { getTranslations } from "next-intl/server";
import { FeedbackForm } from "@/components/client/forms";
import { infoRoute } from "@/components/info-route";
import { IntlScope } from "@/components/intl-scope";
import { Band, Panel } from "@/components/sections";
import { get } from "@/lib/api";
import { tx } from "@/lib/format";
import type { Department } from "@/lib/types";
import { hospitalSiteUrl } from "@/lib/deployment-urls";

export const revalidate = 60;
const SITE = hospitalSiteUrl();

/** QR-friendly: the form comes first; the QR (for printing at wards and counters) beside it. */
const r = infoRoute({
  key: "hospital.feedback",
  path: "/feedback",
  group: "patientInfo",
  extra: async (_p, locale) => {
    const [t, departments] = await Promise.all([getTranslations({ locale, namespace: "feedback" }), get<{ items: Department[] }>("/v1/public/departments", { tags: ["departments"] }).then((x) => x.items)]);
    const qr = await QRCode.toString(`${SITE}/${locale}/feedback`, { type: "svg", margin: 1, color: { dark: "#023F75", light: "#FFFFFF" } });
    return (
      <Band>
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_280px]">
          <Panel className="min-w-0">
            <IntlScope ns={["feedback", "forms"]}>
              <FeedbackForm departments={departments.map((d) => ({ id: d.id, name: tx(d, "name", locale) }))} />
            </IntlScope>
          </Panel>
          <figure className="self-start rounded-panel bg-white p-6 text-center ring-1 ring-line">
            <div className="mx-auto w-48" role="img" aria-label={t("qr")} dangerouslySetInnerHTML={{ __html: qr }} />
            <figcaption className="mt-3 text-small text-muted-foreground">{t("qr")}</figcaption>
          </figure>
        </div>
      </Band>
    );
  },
});
export const generateMetadata = r.generateMetadata;
export default r.Page;
