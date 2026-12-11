import { ApiError } from "../errors.ts";

/** Opaque keyset cursor: base64url("<iso date>|<id>"). Lists sort by (createdAt desc, id desc). */
export function encodeCursor(createdAt: Date, id: string | bigint): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`).toString("base64url");
}

export function decodeCursor(cursor: string | undefined): { createdAt: Date; id: string } | null {
  if (!cursor) return null;
  const raw = Buffer.from(cursor, "base64url").toString("utf8");
  const bar = raw.indexOf("|");
  const createdAt = new Date(raw.slice(0, bar));
  const id = raw.slice(bar + 1);
  if (bar < 0 || Number.isNaN(createdAt.getTime()) || !id) throw new ApiError("bad_request", "Invalid cursor");
  return { createdAt, id };
}

/** Prisma `where` fragment for "after this cursor" in (createdAt desc, id desc) order. */
export function afterCursor(c: { createdAt: Date; id: string } | null) {
  if (!c) return {};
  return { OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: c.id } }] };
}

/** Same, for tables with a bigint id (AuditLog). */
export function afterCursorBigInt(c: { createdAt: Date; id: string } | null) {
  if (!c) return {};
  if (!/^\d+$/.test(c.id)) throw new ApiError("bad_request", "Invalid cursor");
  const id = BigInt(c.id);
  return { OR: [{ createdAt: { lt: c.createdAt } }, { createdAt: c.createdAt, id: { lt: id } }] };
}

/** Takes limit+1 rows, returns the page and the next cursor. */
export function pageResult<T extends { createdAt: Date; id: string | bigint }>(rows: T[], limit: number): { rows: T[]; nextCursor: string | null } {
  const more = rows.length > limit;
  const page = more ? rows.slice(0, limit) : rows;
  const last = page[page.length - 1];
  return { rows: page, nextCursor: more && last ? encodeCursor(last.createdAt, last.id) : null };
}
