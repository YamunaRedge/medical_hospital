import { infoRoute } from "@/components/info-route";

export const revalidate = 60;
const r = infoRoute({ key: "hospital.rights", path: "/patient-rights", group: "patientInfo" });
export const generateMetadata = r.generateMetadata;
export default r.Page;
