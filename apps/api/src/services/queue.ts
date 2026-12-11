/**
 * Live OPD queue per department per Asia/Kolkata day.
 *   waiting -> called -> (serving) -> done      skipped -> (recall) -> called
 * Token numbers are issued under a per-department-per-day advisory lock (no gaps, no repeats).
 * Every change publishes the department's status to Redis pub/sub (`<prefix>queue:<dept>`); the
 * SSE hub fans it out to connected clients on every API instance. Public status carries token
 * numbers and counters only, never names.
 */
import type { FastifyReply, FastifyRequest } from "fastify";
import type { Redis } from "ioredis";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { averageConsultSeconds, estimateWaitMinutes } from "../domain/queue.ts";
import { addDays, istDateOf, istWeekday } from "../domain/slots.ts";
import { ApiError } from "../errors.ts";

type Tx = Prisma.TransactionClient;
type TokenRow = Prisma.QueueTokenGetPayload<object>;

const dayDate = (d: string) => new Date(`${d}T00:00:00Z`);

export function tokenOut(t: TokenRow) {
  return {
    id: t.id,
    departmentId: t.departmentId,
    serviceDate: t.serviceDate.toISOString().slice(0, 10),
    number: t.number,
    status: t.status,
    doctorId: t.doctorId,
    counter: t.counter,
    issuedAt: t.issuedAt.toISOString(),
    calledAt: t.calledAt?.toISOString() ?? null,
    completedAt: t.completedAt?.toISOString() ?? null,
  };
}

export async function issueTokenTx(tx: Tx, deps: Deps, args: { departmentId: string; patientId?: string | null; doctorId?: string | null; appointmentId?: string | null; alertOptIn?: boolean }): Promise<TokenRow> {
  const today = istDateOf(deps.now());
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`queue:${args.departmentId}:${today}`}))`;
  const last = await tx.queueToken.findFirst({ where: { departmentId: args.departmentId, serviceDate: dayDate(today) }, orderBy: { number: "desc" }, select: { number: true } });
  const t = await tx.queueToken.create({
    data: {
      departmentId: args.departmentId,
      serviceDate: dayDate(today),
      number: (last?.number ?? 0) + 1,
      patientId: args.patientId ?? null,
      doctorId: args.doctorId ?? null,
      appointmentId: args.appointmentId ?? null,
      alertOptIn: args.alertOptIn ?? false,
      issuedAt: deps.now(),
    },
  });
  await emitEvent(tx, "queue.token.issued", { type: "QueueToken", id: t.id }, { tokenId: t.id, departmentId: t.departmentId, number: t.number });
  return t;
}

export class QueueService {
  constructor(private readonly deps: Deps) {}

  channel(departmentId: string) {
    return `${this.deps.config.redisPrefix}queue:${departmentId}`;
  }

  /** After COMMIT: push the new status to every SSE client of the department. */
  async publish(departmentId: string): Promise<void> {
    const status = await this.status(departmentId);
    await this.deps.redis.publish(this.channel(departmentId), JSON.stringify(status)).catch(() => undefined);
  }

  async status(departmentId: string) {
    const today = istDateOf(this.deps.now());
    const tokens = await this.deps.db.queueToken.findMany({ where: { departmentId, serviceDate: dayDate(today) }, orderBy: { number: "asc" } });
    const avg = await this.average(departmentId, today, tokens);
    const serving = tokens.filter((t) => t.status === "called" || t.status === "serving");
    const waiting = tokens.filter((t) => t.status === "waiting").length;
    const servers = Math.max(1, new Set(serving.map((t) => t.counter ?? t.doctorId ?? "default")).size);
    return {
      departmentId,
      serviceDate: today,
      nowServing: serving.map((t) => ({ number: t.number, counter: t.counter })),
      waiting,
      avgConsultSeconds: avg.avgSeconds,
      avgSource: avg.source,
      estimatedWaitMinutesForNext: estimateWaitMinutes(waiting > 0 ? 1 : 0, avg.avgSeconds, servers),
      updatedAt: this.deps.now().toISOString(),
    };
  }

  private async average(departmentId: string, today: string, tokens: TokenRow[]) {
    const recent = await this.deps.db.queueStat.findMany({ where: { departmentId, serviceDate: { gte: dayDate(addDays(today, -7)), lt: dayDate(today) } } });
    const schedules = await this.deps.db.doctorSchedule.findMany({ where: { departmentId, weekday: istWeekday(today) }, select: { slotMinutes: true } });
    const slot = schedules.length ? Math.round(schedules.reduce((a, s) => a + s.slotMinutes, 0) / schedules.length) : 10;
    return averageConsultSeconds({
      today: tokens.filter((t) => t.status === "done" && t.calledAt && t.completedAt).map((t) => ({ calledAt: t.calledAt!, completedAt: t.completedAt! })),
      recent: recent.map((r) => ({ avgConsultSeconds: r.avgConsultSeconds, sampleSize: r.sampleSize })),
      scheduleSlotMinutes: slot,
    });
  }

  /**
   * Public token lookup by department + today's number (the number printed on the slip).
   * Numbers and counts only, never names or ids: the same facts the public queue board shows.
   */
  async publicPosition(departmentId: string, number: number) {
    const today = istDateOf(this.deps.now());
    const t = await this.deps.db.queueToken.findFirst({ where: { departmentId, serviceDate: dayDate(today), number } });
    if (!t) throw new ApiError("not_found", "No token with this number today");
    const ahead = t.status === "waiting" ? await this.deps.db.queueToken.count({ where: { departmentId, serviceDate: t.serviceDate, status: "waiting", number: { lt: t.number } } }) : 0;
    const st = await this.status(departmentId);
    return { number: t.number, status: t.status, counter: t.counter, ahead, estimatedWaitMinutes: t.status === "waiting" ? estimateWaitMinutes(ahead + 1, st.avgConsultSeconds, Math.max(1, st.nowServing.length)) : 0, nowServing: st.nowServing.map((s) => s.number), updatedAt: st.updatedAt };
  }

  async position(auth: AuthContext, tokenId: string, reachable: () => Promise<Set<string>>) {
    const t = await this.deps.db.queueToken.findUnique({ where: { id: tokenId } });
    if (!t) throw new ApiError("not_found", "Token not found");
    if (!auth.permissions.has("queue.manage") && !(t.patientId && (await reachable()).has(t.patientId))) throw new ApiError("not_found", "Token not found");
    const ahead = t.status === "waiting" ? await this.deps.db.queueToken.count({ where: { departmentId: t.departmentId, serviceDate: t.serviceDate, status: "waiting", number: { lt: t.number } } }) : 0;
    const st = await this.status(t.departmentId);
    return { token: tokenOut(t), ahead, estimatedWaitMinutes: estimateWaitMinutes(ahead + (t.status === "waiting" ? 1 : 0), st.avgConsultSeconds, Math.max(1, st.nowServing.length)) };
  }

  async issue(req: FastifyRequest, args: { departmentId: string; patientId?: string | null; doctorId?: string | null; appointmentId?: string | null; alertOptIn?: boolean }) {
    const dept = await this.deps.db.department.findUnique({ where: { id: args.departmentId }, select: { id: true } });
    if (!dept) throw new ApiError("not_found", "Department not found");
    const t = await this.deps.db.$transaction(async (tx) => {
      const tok = await issueTokenTx(tx, this.deps, args);
      await writeAudit(tx, metaOf(req), { action: "queue.token.issue", entity: "QueueToken", entityId: tok.id, after: snapshot({ departmentId: tok.departmentId, number: tok.number }) });
      return tok;
    });
    await this.publish(t.departmentId);
    return tokenOut(t);
  }

  async callNext(req: FastifyRequest, departmentId: string, opts: { counter?: string | null; doctorId?: string | null }) {
    const today = istDateOf(this.deps.now());
    const result = await this.deps.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`queue:${departmentId}:${today}`}))`;
      const next = await tx.queueToken.findFirst({
        where: { departmentId, serviceDate: dayDate(today), status: "waiting", ...(opts.doctorId ? { OR: [{ doctorId: opts.doctorId }, { doctorId: null }] } : {}) },
        orderBy: { number: "asc" },
      });
      if (!next) throw new ApiError("not_found", "Nobody is waiting");
      const t = await tx.queueToken.update({ where: { id: next.id }, data: { status: "called", calledAt: this.deps.now(), counter: opts.counter ?? null, doctorId: next.doctorId ?? opts.doctorId ?? null } });
      await writeAudit(tx, metaOf(req), { action: "queue.token.call", entity: "QueueToken", entityId: t.id, after: snapshot({ number: t.number, counter: t.counter }) });
      await emitEvent(tx, "queue.token.called", { type: "QueueToken", id: t.id }, { tokenId: t.id, departmentId, number: t.number, counter: t.counter });
      // "5 ahead" WhatsApp alert: the waiting token that now has exactly 5 people before it.
      const fifth = await tx.queueToken.findMany({ where: { departmentId, serviceDate: dayDate(today), status: "waiting" }, orderBy: { number: "asc" }, skip: 5, take: 1 });
      const alert = fifth[0];
      if (alert?.alertOptIn && !alert.alertSentAt) {
        await tx.queueToken.update({ where: { id: alert.id }, data: { alertSentAt: this.deps.now() } });
        await emitEvent(tx, "queue.token.alert", { type: "QueueToken", id: alert.id }, { tokenId: alert.id, departmentId, number: alert.number, ahead: 5 });
      }
      return t;
    });
    await this.publish(departmentId);
    return tokenOut(result);
  }

  private async transition(req: FastifyRequest, tokenId: string, from: TokenRow["status"][], to: TokenRow["status"], action: string, extra: (t: TokenRow) => Prisma.QueueTokenUpdateInput) {
    const t = await this.deps.db.queueToken.findUnique({ where: { id: tokenId } });
    if (!t) throw new ApiError("not_found", "Token not found");
    const updated = await this.deps.db.$transaction(async (tx) => {
      const n = await tx.queueToken.updateMany({ where: { id: tokenId, status: { in: from } }, data: { status: to } });
      if (n.count !== 1) throw new ApiError("conflict", `Token ${t.number} is ${t.status}; cannot ${action}`);
      const u = await tx.queueToken.update({ where: { id: tokenId }, data: extra(t) });
      await writeAudit(tx, metaOf(req), { action: `queue.token.${action}`, entity: "QueueToken", entityId: tokenId, before: snapshot({ status: t.status }), after: snapshot({ status: to }) });
      if (to === "called") await emitEvent(tx, "queue.token.called", { type: "QueueToken", id: u.id }, { tokenId: u.id, departmentId: u.departmentId, number: u.number, counter: u.counter });
      if (to === "done") await this.updateStat(tx, u);
      return u;
    });
    await this.publish(updated.departmentId);
    return tokenOut(updated);
  }

  skip(req: FastifyRequest, id: string) {
    return this.transition(req, id, ["waiting", "called"], "skipped", "skip", () => ({ skippedAt: this.deps.now() }));
  }
  recall(req: FastifyRequest, id: string) {
    return this.transition(req, id, ["skipped", "called"], "called", "recall", () => ({ calledAt: this.deps.now() }));
  }
  serve(req: FastifyRequest, id: string) {
    return this.transition(req, id, ["called"], "serving", "serve", () => ({ servingAt: this.deps.now() }));
  }
  complete(req: FastifyRequest, id: string) {
    return this.transition(req, id, ["called", "serving"], "done", "complete", () => ({ completedAt: this.deps.now() }));
  }

  /** Rolling stat for the day (kept for later days' "recent" fallback). */
  private async updateStat(tx: Tx, t: TokenRow) {
    const done = await tx.queueToken.findMany({ where: { departmentId: t.departmentId, serviceDate: t.serviceDate, status: "done", calledAt: { not: null }, completedAt: { not: null } }, select: { calledAt: true, completedAt: true } });
    const avg = averageConsultSeconds({ today: done.map((d) => ({ calledAt: d.calledAt!, completedAt: d.completedAt! })), recent: [], scheduleSlotMinutes: 10, minSamples: 1 });
    if (avg.source !== "today") return;
    await tx.queueStat.upsert({
      where: { departmentId_serviceDate: { departmentId: t.departmentId, serviceDate: t.serviceDate } },
      create: { departmentId: t.departmentId, serviceDate: t.serviceDate, avgConsultSeconds: avg.avgSeconds, sampleSize: avg.samples },
      update: { avgConsultSeconds: avg.avgSeconds, sampleSize: avg.samples },
    });
  }
}

/**
 * Server-Sent Events hub: one Redis subscriber per API process, fan-out to local clients.
 * Clients get `event: status` on connect and on every change, plus a heartbeat comment every 15 s.
 */
export class QueueHub {
  private readonly clients = new Map<string, Set<FastifyReply>>();
  private sub: Redis | null = null;

  constructor(
    private readonly redis: Redis,
    private readonly prefix: string,
  ) {}

  private async ensureSubscribed() {
    if (this.sub) return;
    this.sub = this.redis.duplicate();
    this.sub.on("error", () => undefined);
    await this.sub.psubscribe(`${this.prefix}queue:*`);
    this.sub.on("pmessage", (_p, channel, message) => {
      const dept = channel.slice(`${this.prefix}queue:`.length);
      for (const reply of this.clients.get(dept) ?? []) reply.raw.write(`event: status\ndata: ${message}\n\n`);
    });
  }

  async attach(departmentId: string, reply: FastifyReply, initial: unknown): Promise<void> {
    await this.ensureSubscribed();
    reply.hijack();
    reply.raw.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-store",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    reply.raw.write(`retry: 3000\nevent: status\ndata: ${JSON.stringify(initial)}\n\n`);
    const set = this.clients.get(departmentId) ?? new Set<FastifyReply>();
    set.add(reply);
    this.clients.set(departmentId, set);
    const heartbeat = setInterval(() => reply.raw.write(`: keep-alive\n\n`), 15_000);
    reply.raw.on("close", () => {
      clearInterval(heartbeat);
      set.delete(reply);
    });
  }

  connected(departmentId: string): number {
    return this.clients.get(departmentId)?.size ?? 0;
  }

  async close(): Promise<void> {
    for (const set of this.clients.values()) for (const r of set) r.raw.end();
    this.clients.clear();
    this.sub?.disconnect();
    this.sub = null;
  }
}
