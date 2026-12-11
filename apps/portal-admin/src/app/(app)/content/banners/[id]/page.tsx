import type { Metadata } from "next";
import { ContentEditorPage } from "@/admin/content/editor-page";

export const metadata: Metadata = { title: "Poster" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ContentEditorPage kind="banners" id={id} />;
}
