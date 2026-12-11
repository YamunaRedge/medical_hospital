import { infoRoute } from "@/components/info-route";

export const revalidate = 60;
const r = infoRoute({ key: "hospital.terms", path: "/terms", group: "legal" });
export const generateMetadata = r.generateMetadata;
export default r.Page;
