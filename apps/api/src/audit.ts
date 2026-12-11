/**
 * Audit + outbox helpers. Rule (BUILD_PROMPT §3): every state change writes its rows, an
 * AuditLog row and an OutboxEvent in ONE transaction. Call both with the same `tx`.
 * Security events without a state change (failed login, permission denied) write an audit
 * row on their own.
 */
import type { FastifyRequest } from "fastify";
import { EVENT_SCHEMAS, type EventPayload, type EventType } from "@nmh/contracts";
import type { Prisma, PrismaClient } from "@nmh/db";

export type Tx = Prisma.TransactionClient | PrismaClient;

export interface RequestMeta {
  actorUserId: string | null;
  actorRole: string | null;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
}

export function metaOf(req: FastifyRequest, actor?: { userId: string; roles: readonly string[] } | null): RequestMeta {
  const a = actor ?? req.auth;
  return {
    actorUserId: a?.userId ?? null,
    actorRole: a ? [...a.roles].sort().join(",") || null : null,
    ip: req.ip ?? null,
    userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"].slice(0, 300) : null,
    requestId: req.id,
  };
}

/** Keys whose values never go into before/after snapshots. */
const SECRET_FIELDS = new Set(["passwordHash", "password", "secretEnc", "codeHash", "refreshTokenHash", "value"]);

/** Strips secrets and turns Dates/BigInts into JSON-safe values. */
export function snapshot(obj: Record<string, unknown> | null | undefined, keep?: readonly string[]): Prisma.InputJsonValue | undefined {
  if (!obj) return undefined;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (keep ? !keep.includes(k) : SECRET_FIELDS.has(k)) continue;
    out[k] = v instanceof Date ? v.toISOString() : typeof v === "bigint" ? v.toString() : v;
  }
  return out as Prisma.InputJsonValue;
}

export interface AuditEntry {
  action: string;
  entity: string;
  entityId?: string | null;
  before?: Prisma.InputJsonValue;
  after?: Prisma.InputJsonValue;
}

export async function writeAudit(tx: Tx, meta: RequestMeta, e: AuditEntry): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorUserId: meta.actorUserId,
      actorRole: meta.actorRole,
      action: e.action,
      entity: e.entity,
      entityId: e.entityId ?? null,
      before: e.before,
      after: e.after,
      ip: meta.ip,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    },
  });
}

/** Writes a typed, schema-validated event to the outbox (relayed by the worker). */
export async function emitEvent<T extends EventType>(tx: Tx, type: T, aggregate: { type: string; id: string }, payload: EventPayload<T>): Promise<string> {
  const valid = EVENT_SCHEMAS[type].parse(payload);
  const row = await tx.outboxEvent.create({
    data: { type, aggregateType: aggregate.type, aggregateId: aggregate.id, payload: valid as Prisma.InputJsonValue },
    select: { id: true },
  });
  return row.id;
}
