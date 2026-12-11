import type { Metadata } from "next";
import { ContentListPage } from "@/admin/content/list-page";

export const metadata: Metadata = { title: "Departments" };

export default function Page() {
  return <ContentListPage kinds={["departments"]} />;
}
