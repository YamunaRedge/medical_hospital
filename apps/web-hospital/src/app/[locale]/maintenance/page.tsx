import { getTranslations } from "next-intl/server";
import { CallButton } from "@/components/actions";
import { infoRoute } from "@/components/info-route";
import { tel } from "@/lib/format";
import { contactOf } from "@/lib/site";

export const revalidate = 300;

const r = infoRoute({
  key: "hospital.maintenance",
  path: "/maintenance",
  group: "legal",
  actions: async (locale) => {
    const [ta, tn, { contact }] = await Promise.all([getTranslations({ locale, namespace: "actions" }), getTranslations({ locale, namespace: "nav" }), contactOf(locale)]);
    return (
      <>
        <CallButton label={`${tn("emergency")}: ${contact.emergency}`} href={tel(contact.emergency)} t="danger" />
        <CallButton label={`${ta("call")}: ${contact.reception}`} href={tel(contact.reception)} t="primary" />
      </>
    );
  },
});
export const generateMetadata = async (p: { params: Promise<{ locale: string }> }) => ({ ...(await r.generateMetadata(p)), robots: { index: false, follow: false } });
export default r.Page;
