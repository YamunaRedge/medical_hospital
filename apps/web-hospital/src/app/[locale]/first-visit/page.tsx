import { infoRoute } from "@/components/info-route";
import { getTranslations } from "next-intl/server";
import { PrintButton } from "@/components/client/print-button";

export const revalidate = 60;
const r = infoRoute({ key: "hospital.first-visit", path: "/first-visit", group: "patientInfo", actions: async (locale) => <PrintButton label={(await getTranslations({ locale, namespace: "info" }))("print")} /> });
export const generateMetadata = r.generateMetadata;
export default r.Page;
