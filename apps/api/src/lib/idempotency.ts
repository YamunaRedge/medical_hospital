/**
 * Idempotency-Key for creating endpoints (BUILD_PROMPT 4.1). The first request with a key runs;
 * a retry with the same key and body gets the stored response; the same key with a different
 * body is 409 idempotency_conflict; a retry while the first is still running is 409 conflict.
 * Keys are scoped per route and per caller, and expire after 24 hours.
 */
import { createHash } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { Prisma } from "@nmh/db";
import type { Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";

export async function idempotent<T>(deps: Deps, req: FastifyRequest, route: string, actorKey: string, run: () => Promise<{ status: number; body: T }>): Promise<{ status: number; body: T; replayed: boolean }> {
  const key = req.headers["idempotency-key"];
  if (typeof key !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) throw new ApiError("bad_request", "Idempotency-Key header (8-128 letters, digits, - or _) is required");
  const requestHash = createHash("sha256").update(JSON.stringify(req.body ?? null)).digest("hex");
  try {
    await deps.db.idempotencyRecord.create({ data: { key, route, actorKey, requestHash, expiresAt: new Date(deps.now().getTime() + 24 * 3600_000) } });
  } catch (e) {
    if ((e as { code?: string }).code !== "P2002") throw e;
    const prev = await deps.db.idempotencyRecord.findUnique({ where: { key_route_actorKey: { key, route, actorKey } } });
    if (!prev) throw new ApiError("conflict", "Please retry");
    if (prev.expiresAt <= deps.now()) {
      await deps.db.idempotencyRecord.delete({ where: { id: prev.id } });
      return idempotent(deps, req, route, actorKey, run);
    }
    if (prev.requestHash !== requestHash) throw new ApiError("idempotency_conflict", "This Idempotency-Key was used with a different request");
    if (prev.statusCode === null) throw new ApiError("conflict", "The original request is still being processed");
    return { status: prev.statusCode, body: prev.responseBody as T, replayed: true };
  }
  try {
    const out = await run();
    await deps.db.idempotencyRecord.update({ where: { key_route_actorKey: { key, route, actorKey } }, data: { statusCode: out.status, responseBody: out.body as Prisma.InputJsonValue } });
    return { ...out, replayed: false };
  } catch (e) {
    // Failed requests may be retried with the same key.
    await deps.db.idempotencyRecord.delete({ where: { key_route_actorKey: { key, route, actorKey } } }).catch(() => undefined);
    throw e;
  }
}
