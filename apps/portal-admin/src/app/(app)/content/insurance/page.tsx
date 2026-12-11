import type { Metadata } from "next";
import { ContentListPage } from "@/admin/content/list-page";

export const metadata: Metadata = { title: "Insurance & schemes" };

export default function Page() {
  return <ContentListPage kinds={["schemes", "insurers"]} />;
}
