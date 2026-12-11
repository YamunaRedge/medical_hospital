import "server-only";
import { ApiNotFound, get } from "./api";
import { sectionsOf, type InfoPageData } from "./pages";

/**
 * Home "Why Narayana" text from page `hospital.home-why` (admin-editable): one reason per
 * list item written "Title: sentence". Null if the page is missing, so the home page still renders.
 */
export async function loadWhy(locale: string): Promise<{ reasons: { title: string; text: string }[] } | null> {
  let page: InfoPageData;
  try {
    page = await get<InfoPageData>("/v1/public/pages/hospital.home-why" as "/v1/public/pages/{key}", { tags: ["content"] });
  } catch (e) {
    if (e instanceof ApiNotFound) return null;
    throw e;
  }
  const items = sectionsOf(page, locale).find((s) => s.id === "reasons")?.items ?? [];
  return {
    reasons: items.map((x) => {
      const i = x.indexOf(":");
      return i > 0 ? { title: x.slice(0, i).trim(), text: x.slice(i + 1).trim() } : { title: x, text: "" };
    }),
  };
}
