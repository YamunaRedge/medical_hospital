import { infoRoute } from "@/components/info-route";

export const revalidate = 60;
const r = infoRoute({ key: "hospital.accessibility", path: "/accessibility", group: "legal" });
export const generateMetadata = r.generateMetadata;
export default r.Page;
