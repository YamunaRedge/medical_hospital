/**
 * The admin catalog API (/v1/admin/catalog/<type>): versioned content (draft -> publish -> rollback,
 * archive) and plain, live-at-once lists (schedules, leave, media). The API enforces every
 * permission; the admin only hides what a role cannot use.
 */
import { api, getJson, PH, sendJson, unwrap } from "../api";

export type VersionedType = "doctors" | "departments" | "services" | "packages" | "lab-tests" | "schemes" | "insurers" | "faqs" | "banners" | "gallery" | "camps" | "jobs" | "content-blocks";
export type PlainType = "schedules" | "leaves" | "holidays" | "media" | "service-categories" | "lab-categories" | "synonyms";
export type Data = Record<string, unknown>;

export interface ListRow {
  id: string;
  status: "draft" | "published" | "archived";
  title: string;
  hasDraft: boolean;
  publishedAt: string | null;
  updatedAt: string;
  website?: string;
  placement?: string;
  changeLabel?: string;
}

export interface VersionInfo {
  version: number;
  status: "draft" | "published" | "superseded";
  createdAt: string;
  createdById: string | null;
  publishedAt: string | null;
}

export interface CatalogItem {
  id: string;
  status: "draft" | "published" | "archived";
  publishedAt: string | null;
  live: Data | null;
  draft: { version: number; data: Data; previewToken: string } | null;
  versions: VersionInfo[];
}

const base = (t: VersionedType) => `/v1/admin/catalog/${t}`;

export async function listAll(type: VersionedType, max = 1000): Promise<ListRow[]> {
  const out: ListRow[] = [];
  let cursor: string | null = null;
  do {
    const page: { items: ListRow[]; nextCursor: string | null } = await getJson(`${base(type)}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    out.push(...page.items);
    cursor = page.nextCursor;
  } while (cursor && out.length < max);
  return out;
}

export const getItem = (type: VersionedType, id: string) => getJson<CatalogItem>(`${base(type)}/${encodeURIComponent(id)}`);
export const createItem = (type: VersionedType, data: Data) => sendJson<CatalogItem>("POST", base(type), data);
export const saveDraft = (type: VersionedType, id: string, data: Data) => sendJson<CatalogItem>("PUT", `${base(type)}/${encodeURIComponent(id)}/draft`, data);
export const publishItem = (type: VersionedType, id: string) => sendJson<CatalogItem>("POST", `${base(type)}/${encodeURIComponent(id)}/publish`);
export const rollbackItem = (type: VersionedType, id: string, toVersion: number) => sendJson<CatalogItem>("POST", `${base(type)}/${encodeURIComponent(id)}/rollback`, { toVersion });
export const archiveItem = (type: VersionedType, id: string) => sendJson<CatalogItem>("POST", `${base(type)}/${encodeURIComponent(id)}/archive`);

const plainBase = (t: PlainType) => `/v1/admin/catalog/${t}`;
export const plainList = <T = Data>(type: PlainType, query = "") => getJson<{ items: T[] }>(`${plainBase(type)}${query}`).then((r) => r.items);
export const plainCreate = <T = Data>(type: PlainType, data: Data) => sendJson<T>("POST", plainBase(type), data);
export const plainUpdate = <T = Data>(type: PlainType, id: string, data: Data) => sendJson<T>("PUT", `${plainBase(type)}/${encodeURIComponent(id)}`, data);
export const plainDelete = (type: PlainType, id: string) => sendJson<{ ok: true }>("DELETE", `${plainBase(type)}/${encodeURIComponent(id)}`);

export interface MediaRow {
  id: string;
  fileId: string;
  altTe: string;
  altEn: string;
  width: number;
  height: number;
  url: string | null;
}

async function imageSize(blob: Blob): Promise<{ width: number; height: number }> {
  const bmp = await createImageBitmap(blob);
  const size = { width: bmp.width, height: bmp.height };
  bmp.close();
  return size;
}

/**
 * Uploads a website image: presigned POST straight to storage, the API verifies it, then a media
 * asset with Telugu and English alt text is created. Returns the new media row.
 */
export async function uploadMedia(blob: Blob, alt: { te: string; en: string }, category?: string, placement = "homepage"): Promise<MediaRow> {
  if (category === "posters") {
    const form = new FormData();
    form.append("image", blob, "banner.jpg");
    form.append("placement", placement);
    form.append("altTe", alt.te);
    form.append("altEn", alt.en);
    const response = await fetch("/v1/admin/catalog/media/local-upload", {
      method: "POST",
      headers: PH,
      body: form,
      credentials: "same-origin",
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: "The photo could not be uploaded." })) as { message?: string };
      throw new Error(error.message ?? "The photo could not be uploaded.");
    }
    return await response.json() as MediaRow;
  }
  const ticket = await unwrap<{ fileId: string; url: string; fields: Record<string, string> }>(
    api.POST("/v1/files/uploads", { params: { header: PH }, body: { purpose: "media", mime: blob.type || "image/jpeg", sizeBytes: blob.size, filename: "photo.jpg" } as never }),
  );
  const form = new FormData();
  for (const [k, v] of Object.entries(ticket.fields)) form.append(k, v);
  form.append("file", blob, "photo.jpg");
  const put = await fetch(ticket.url, { method: "POST", body: form });
  if (!put.ok) throw new Error(`The image could not be stored (${put.status}).`);
  await unwrap(api.POST("/v1/files/{id}/complete", { params: { header: PH, path: { id: ticket.fileId } } }));
  const { width, height } = await imageSize(blob);
  return plainCreate<MediaRow>("media", { fileId: ticket.fileId, altTe: alt.te, altEn: alt.en, width, height, ...(category ? { category } : {}) });
}

export async function uploadBannerImages(
  files: File[],
  details: { placement: string; titleTe: string; titleEn: string; altTe: string; altEn: string; sortOrder: number; published: boolean; intervalMs: number; transitionMs: number },
): Promise<{ items: Record<string, unknown>[] }> {
  const form = new FormData();
  form.append("placement", details.placement);
  form.append("titleTe", details.titleTe);
  form.append("titleEn", details.titleEn);
  form.append("altTe", details.altTe);
  form.append("altEn", details.altEn);
  form.append("sortOrder", String(details.sortOrder));
  form.append("published", String(details.published));
  form.append("intervalMs", String(details.intervalMs));
  form.append("transitionMs", String(details.transitionMs));
  for (const file of files) form.append("images", file, file.name);
  const response = await fetch("/v1/admin/catalog/banners/upload", {
    method: "POST",
    headers: PH,
    body: form,
    credentials: "same-origin",
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "The banners could not be uploaded." })) as { message?: string };
    throw new Error(error.message ?? "The banners could not be uploaded.");
  }
  return await response.json() as { items: Record<string, unknown>[] };
}

export async function updateBannerCarousel(config: {
  placement: string;
  intervalMs: number;
  transitionMs: number;
  autoplay: boolean;
  arrows: boolean;
  indicators: boolean;
}): Promise<void> {
  const response = await fetch("/v1/admin/catalog/banners/config", {
    method: "POST",
    headers: { ...PH, "content-type": "application/json" },
    body: JSON.stringify(config),
    credentials: "same-origin",
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "Carousel settings could not be saved." })) as { message?: string };
    throw new Error(error.message ?? "Carousel settings could not be saved.");
  }
}
