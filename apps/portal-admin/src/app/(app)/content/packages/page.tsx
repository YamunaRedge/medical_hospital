import type { Metadata } from "next";
import { ContentListPage } from "@/admin/content/list-page";

export const metadata: Metadata = { title: "Health packages" };

export default function Page() {
  return <ContentListPage kinds={["packages"]} />;
}
