import "server-only";
import type { TourStop } from "@/components/tour-viewer";
import { ApiNotFound, get } from "./api";
import { headOf, loadPage, sectionsOf } from "./pages";
import type { Media } from "./types";

/**
 * The virtual tour, all admin-editable: the stops (names, descriptions, order) are the text blocks of
 * page `hospital.virtual-tour`; a stop's photo is the gallery item in category `tour-<stop>`; a
 * paragraph that is a https:// link becomes the stop's 360-degree embed.
 */
export async function loadTour(locale: string): Promise<{ title: string; summary: string; stops: TourStop[] }> {
  const [pageResult, gallery] = await Promise.all([
    loadPage("hospital.virtual-tour").catch((error: unknown) => error instanceof ApiNotFound ? null : Promise.reject(error)),
    get<{ items: { category: string; media: Media | null }[] }>("/v1/public/gallery", { params: { query: { site: "hospital" } }, tags: ["gallery"] }).then((r) => r.items),
  ]);
  if (!pageResult) return { title: "", summary: "", stops: [] };
  const page = pageResult;
  const photoOf = new Map(gallery.filter((g) => g.category.startsWith("tour-") && g.media).map((g) => [g.category.slice(5), g.media!]));
  const stops = sectionsOf(page, locale).map((s) => {
    const embedUrl = s.paragraphs.find((p) => /^https:\/\/\S+$/.test(p)) ?? null;
    return { slug: s.id, name: s.heading, desc: s.paragraphs.filter((p) => p !== embedUrl).join(" "), photo: photoOf.get(s.id) ?? null, embedUrl };
  });
  return { ...headOf(page, locale), stops };
}
