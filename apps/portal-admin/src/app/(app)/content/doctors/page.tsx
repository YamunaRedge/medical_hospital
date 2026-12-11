import type { Metadata } from "next";
import { ContentListPage } from "@/admin/content/list-page";

export const metadata: Metadata = { title: "Doctors" };

export default function Page() {
  return <ContentListPage kinds={["doctors"]} />;
}
