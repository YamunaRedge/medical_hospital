import { infoRoute } from "@/components/info-route";

export const revalidate = 60;
const r = infoRoute({ key: "hospital.admission", path: "/admission-discharge", group: "patientInfo", clinical: true });
export const generateMetadata = r.generateMetadata;
export default r.Page;
