import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SectionPage } from "@/admin/pages/section";
import { ALL_ITEMS, itemForPath } from "@/admin/nav";

/** Sections not built yet (the built ones have their own routes). */
const OWN_ROUTES = new Set(["/", "/system/users", "/system/audit", "/content/doctors", "/content/departments", "/content/packages", "/content/faqs", "/content/banners", "/content/insurance"]);
const sections = ALL_ITEMS.filter((i) => !OWN_ROUTES.has(i.href));

export function generateStaticParams() {
  return sections.map((i) => ({ slug: i.href.slice(1).split("/") }));
}
export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ slug: string[] }> }): Promise<Metadata> {
  const item = itemForPath(`/${(await params).slug.join("/")}`);
  return { title: item?.label ?? "Not found" };
}

export default async function Section({ params }: { params: Promise<{ slug: string[] }> }) {
  const item = itemForPath(`/${(await params).slug.join("/")}`);
  if (!item || OWN_ROUTES.has(item.href)) notFound();
  return <SectionPage itemKey={item.key} />;
}
