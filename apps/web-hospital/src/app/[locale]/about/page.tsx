import { infoRoute } from "@/components/info-route";

export const revalidate = 60;
const r = infoRoute({ key: "hospital.about", path: "/about", group: "about" });
export const generateMetadata = r.generateMetadata;
export default r.Page;
