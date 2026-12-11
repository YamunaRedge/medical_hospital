import type { Metadata } from "next";
import { ContentListPage } from "@/admin/content/list-page";

export const metadata: Metadata = { title: "FAQs" };

export default function Page() {
  return <ContentListPage kinds={["faqs"]} />;
}
