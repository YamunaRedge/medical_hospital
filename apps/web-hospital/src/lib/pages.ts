import "server-only";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ApiNotFound, get } from "./api";

/** An information page's text from the API (admin-editable; rendered as plain text, never HTML). */
export interface PageBlock {
  key: string;
  type: "plain" | "list" | "richtext" | "table";
  te: string;
  en: string;
  sortOrder: number;
  updatedAt: string;
}
export interface InfoPageData {
  key: string;
  titleTe: string;
  titleEn: string;
  updatedAt: string;
  blocks: PageBlock[];
}

/** A section parsed from a block: "Heading\n\npara\n\npara" (plain) or "Heading\nitem\nitem" (list). */
export interface Section {
  id: string;
  kind: "plain" | "list";
  heading: string;
  paragraphs: string[];
  items: string[];
}

export async function loadPage(key: string): Promise<InfoPageData> {
  try {
    return await get<InfoPageData>(`/v1/public/pages/${key}` as "/v1/public/pages/{key}", { tags: ["content"] });
  } catch (e) {
    if (e instanceof ApiNotFound) notFound();
    throw e;
  }
}

const text = (b: PageBlock, locale: string) => (locale === "en" ? b.en : b.te).replace(/\r\n/g, "\n").trim();

/** Title + summary from the `<page>.head` block (falls back to the page title). */
export function headOf(p: InfoPageData, locale: string): { title: string; summary: string } {
  const head = p.blocks.find((b) => b.key.endsWith(".head"));
  const [title = "", ...rest] = head ? text(head, locale).split("\n") : [];
  return { title: title || (locale === "en" ? p.titleEn : p.titleTe), summary: rest.join(" ").trim() };
}

export function sectionsOf(p: InfoPageData, locale: string): Section[] {
  return p.blocks
    .filter((b) => !b.key.endsWith(".head"))
    .map((b) => {
      const id = b.key.split(".").pop()!;
      const t = text(b, locale);
      if (b.type === "list") {
        const [heading = "", ...items] = t.split("\n").map((s) => s.trim()).filter(Boolean);
        return { id, kind: "list" as const, heading, paragraphs: [], items };
      }
      const [heading = "", ...paragraphs] = t.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
      return { id, kind: "plain" as const, heading, paragraphs, items: [] };
    });
}

export const section = (p: InfoPageData, locale: string, id: string) => sectionsOf(p, locale).find((s) => s.id === id);

/** Metadata with the canonical URL and te/en alternates (hreflang). */
export function pageMeta(locale: string, path: string, title: string, description?: string): Metadata {
  return {
    title,
    description: description || undefined,
    alternates: { canonical: `/${locale}${path}`, languages: { te: `/te${path}`, en: `/en${path}`, "x-default": `/te${path}` } },
    openGraph: { title, description: description || undefined, url: `/${locale}${path}` },
  };
}

export async function infoMeta(key: string, locale: string, path: string): Promise<Metadata> {
  const p = await loadPage(key);
  const h = headOf(p, locale);
  return pageMeta(locale, path, h.title, h.summary);
}
