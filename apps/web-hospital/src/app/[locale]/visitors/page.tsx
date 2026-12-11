import { infoRoute } from "@/components/info-route";

export const revalidate = 60;
const r = infoRoute({ key: "hospital.visitors", path: "/visitors", group: "patientInfo" });
export const generateMetadata = r.generateMetadata;
export default r.Page;
