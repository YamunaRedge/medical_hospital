import type { Metadata } from "next";
import { UiKitPage } from "@/admin/pages/ui-kit";

export const metadata: Metadata = { title: "UI kit", robots: { index: false } };

export default function UiKit() {
  return <UiKitPage />;
}
