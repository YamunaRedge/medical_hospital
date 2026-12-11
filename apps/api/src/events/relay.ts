/**
 * Outbox relay: moves committed OutboxEvent rows onto the Redis stream.
 *
 * Rows are claimed with FOR UPDATE SKIP LOCKED (several relays never publish the same row at
 * the same time), XADDed, then marked published, all inside one transaction. If the process
 * dies after XADD but before COMMIT, the row is published again later: delivery is
 * at-least-once, and consumers make the EFFECT exactly-once (ProcessedEvent).
 */
import type { Redis } from "ioredis";
import type { PrismaClient } from "@nmh/db";
import { eventFields } from "../jobs/queues.ts";

interface Row {
  id: string;
  type: string;
  aggregateType: string;
  aggregateId: string;
  payload: unknown;
  createdAt: Date;
}

/**
 * onlyAggregates / createdAfter (tests only) restrict the relay to rows of the given aggregates,
 * or created after a moment, so a test never claims other tests' rows.
 */
export async function relayOnce(db: PrismaClient, redis: Redis, stream: string, batch = 100, onlyAggregates?: string[], createdAfter?: Date): Promise<number> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Row[]>`
      SELECT id, type, "aggregateType", "aggregateId", payload, "createdAt"
      FROM "OutboxEvent"
      WHERE "publishedAt" IS NULL
        AND (${onlyAggregates ?? null}::text[] IS NULL OR "aggregateId" = ANY(${onlyAggregates ?? null}::text[]))
        AND (${createdAfter ?? null}::timestamp IS NULL OR "createdAt" >= ${createdAfter ?? null}::timestamp)
      ORDER BY "createdAt", id
      LIMIT ${batch}
      FOR UPDATE SKIP LOCKED`;
    if (rows.length === 0) return 0;
    const pipe = redis.multi();
    for (const r of rows) pipe.xadd(stream, "*", ...eventFields(r)); // no MAXLEN: trimming never drops pending entries (trimStream)
    const res = await pipe.exec();
    if (!res || res.some(([err]) => err)) throw new Error("XADD failed");
    await tx.outboxEvent.updateMany({ where: { id: { in: rows.map((r) => r.id) } }, data: { publishedAt: new Date(), attempts: { increment: 1 } } });
    return rows.length;
  });
}

const idLess = (a: string, b: string) => {
  const [am, as] = a.split("-").map(Number) as [number, number];
  const [bm, bs] = b.split("-").map(Number) as [number, number];
  return am < bm || (am === bm && as < bs);
};

/**
 * Trims the stream without losing anything a consumer still needs: the cut-off is the oldest
 * of (each group's oldest pending entry, or its last-delivered id when nothing is pending).
 * With no consumer groups nothing is trimmed.
 */
export async function trimStream(redis: Redis, stream: string): Promise<number> {
  const groups = (await redis.xinfo("GROUPS", stream).catch(() => [])) as unknown[][];
  if (!groups.length) return 0;
  let cut: string | null = null;
  for (const g of groups) {
    const info: Record<string, unknown> = {};
    for (let i = 0; i + 1 < g.length; i += 2) info[String(g[i])] = g[i + 1];
    const name = String(info.name);
    let floor = String(info["last-delivered-id"] ?? "0-0");
    if (Number(info.pending ?? 0) > 0) {
      const summary = (await redis.xpending(stream, name)) as [number, string | null, string | null, unknown];
      if (summary[1]) floor = summary[1];
    }
    if (cut === null || idLess(floor, cut)) cut = floor;
  }
  if (!cut || cut === "0-0") return 0;
  return (await redis.xtrim(stream, "MINID", cut)) as number;
}

export class OutboxRelay {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private stopped = false;
  private lastTrim = 0;

  constructor(
    private readonly db: PrismaClient,
    private readonly redis: Redis,
    private readonly stream: string,
    private readonly opts: { intervalMs: number; onError: (err: unknown) => void; onlyAggregates?: () => string[]; createdAfter?: Date },
  ) {}

  start(): void {
    this.stopped = false;
    const tick = async () => {
      if (this.stopped) return;
      if (!this.running) {
        this.running = true;
        try {
          // Drain: keep going while full batches come back.
          while (!this.stopped && (await relayOnce(this.db, this.redis, this.stream, 100, this.opts.onlyAggregates?.(), this.opts.createdAfter)) === 100);
          if (Date.now() - this.lastTrim > 60_000) {
            this.lastTrim = Date.now();
            await trimStream(this.redis, this.stream);
          }
        } catch (err) {
          this.opts.onError(err);
        } finally {
          this.running = false;
        }
      }
      if (!this.stopped) this.timer = setTimeout(() => void tick(), this.opts.intervalMs);
    };
    void tick();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    while (this.running) await new Promise((r) => setTimeout(r, 20));
  }
}
