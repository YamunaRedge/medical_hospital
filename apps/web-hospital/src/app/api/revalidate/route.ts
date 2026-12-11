/**
 * Signed revalidate endpoint (PLAN 1, "Caching"): after a publish the API worker POSTs
 * { tags, entityType, eventId } with x-nmh-signature = HMAC-SHA256(body) under the key derived
 * from SESSION_SECRET (same HKDF as apps/api). Pages tagged "public" or with a listed tag refresh.
 */
import { createHmac, hkdfSync, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";

const key = () => Buffer.from(hkdfSync("sha256", process.env.SESSION_SECRET ?? "", "nmh-api", "nmh:revalidate", 32));
const ALLOWED = new Set(["public", "departments", "doctors", "services", "packages", "faqs", "settings", "schemes", "camps", "gallery", "banners", "content"]);

export async function POST(req: Request): Promise<Response> {
  if (!process.env.SESSION_SECRET) return Response.json({ error: "not configured" }, { status: 503 });
  const raw = await req.text();
  const sig = Buffer.from(req.headers.get("x-nmh-signature") ?? "", "utf8");
  const want = Buffer.from(createHmac("sha256", key()).update(raw).digest("hex"), "utf8");
  // Byte lengths (not string lengths): timingSafeEqual throws on unequal buffers.
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return Response.json({ error: "bad signature" }, { status: 401 });
  let tags: string[] = [];
  try {
    const body = JSON.parse(raw) as { tags?: unknown };
    tags = Array.isArray(body.tags) ? body.tags.filter((t): t is string => typeof t === "string") : [];
  } catch {
    return Response.json({ error: "bad json" }, { status: 400 });
  }
  // The API's cache tags are the entity names; anything unknown refreshes all public pages.
  const mapped = new Set(tags.map((t) => t.split(":")[0]!).filter((t) => ALLOWED.has(t)));
  if (!mapped.size) mapped.add("public");
  for (const t of mapped) revalidateTag(t, "max");
  return Response.json({ revalidated: [...mapped] });
}
