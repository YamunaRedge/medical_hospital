/**
 * Idempotent stream consumer (one Redis consumer group per consumer name).
 *
 * Exactly-once EFFECT on top of at-least-once delivery:
 *   - the handler runs inside a DB transaction that first inserts ProcessedEvent(consumer,
 *     eventId); a duplicate delivery finds the row and does nothing;
 *   - the stream entry is XACKed only after COMMIT. A crash before XACK leaves the entry in
 *     the group's pending list; on restart the consumer reads its own pending entries first,
 *     and other instances reclaim idle ones with XAUTOCLAIM;
 *   - after `maxDeliveries` failed deliveries the entry goes to DeadLetter (visible in admin)
 *     and is acknowledged, so one poison event cannot block the stream.
 */
import type { Redis } from "ioredis";
import { isEventType, parseEventPayload, type DomainEvent, type EventType } from "@nmh/contracts";
import type { Prisma} from "@nmh/db";
import { type PrismaClient } from "@nmh/db";

export type Handler = (tx: Prisma.TransactionClient, event: DomainEvent) => Promise<void>;
export type AfterCommit = (event: DomainEvent) => Promise<void>;

export interface ConsumerSpec {
  name: string;
  handlers: Partial<Record<EventType, Handler>>;
  /** Side effects that must run after the transaction commits (e.g. enqueue BullMQ jobs). */
  afterCommit?: Partial<Record<EventType, AfterCommit>>;
}

export interface ConsumerOptions {
  stream: string;
  /** Stable per instance (e.g. "notify-1"), so a restarted process finds its own pending entries. */
  instance: string;
  blockMs: number;
  /** Pending entries idle longer than this are re-delivered (retry / taken over from a dead instance). */
  claimIdleMs: number;
  maxDeliveries: number;
  log: { warn(o: object, m: string): void; error(o: object, m: string): void };
  /** Test hook: runs after COMMIT and before XACK (simulates a crash in that window). */
  beforeAck?: (event: DomainEvent) => Promise<void>;
}

type Entry = [id: string, fields: string[]];

function toEvent(fields: string[]): { event: DomainEvent | null; target: string | null; raw: Record<string, string> } {
  const raw: Record<string, string> = {};
  for (let i = 0; i + 1 < fields.length; i += 2) raw[fields[i]!] = fields[i + 1]!;
  const target = raw.target ?? null;
  if (!raw.id || !raw.type || !isEventType(raw.type)) return { event: null, target, raw };
  return {
    event: {
      id: raw.id,
      type: raw.type,
      aggregateType: raw.aggregateType ?? "",
      aggregateId: raw.aggregateId ?? "",
      payload: parseEventPayload(raw.type, JSON.parse(raw.payload ?? "{}")),
      createdAt: raw.createdAt ?? "",
    },
    target,
    raw,
  };
}

export class StreamConsumer {
  private stopped = true;
  private loop: Promise<void> | null = null;
  private lastClaim = 0;
  private readonly conn: Redis;

  constructor(
    private readonly db: PrismaClient,
    redis: Redis,
    private readonly spec: ConsumerSpec,
    private readonly opts: ConsumerOptions,
  ) {
    // Blocking reads need a dedicated connection.
    this.conn = redis.duplicate();
  }

  get group(): string {
    return this.spec.name;
  }

  async start(): Promise<void> {
    try {
      // "0": a new group also processes events published before it existed.
      await this.conn.xgroup("CREATE", this.opts.stream, this.spec.name, "0", "MKSTREAM");
    } catch (e) {
      if (!String((e as Error).message).includes("BUSYGROUP")) throw e;
    }
    this.stopped = false;
    this.loop = this.run();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    await this.loop?.catch(() => undefined);
    this.conn.disconnect();
  }

  private async run(): Promise<void> {
    // 1) Entries this instance received before a crash/restart and never acknowledged.
    await this.drainOwnPending();
    // 2) New entries, plus periodic reclaiming of idle pending entries (retries, dead instances).
    while (!this.stopped) {
      try {
        if (Date.now() - this.lastClaim >= Math.min(this.opts.claimIdleMs, 5_000)) {
          this.lastClaim = Date.now();
          await this.reclaimIdle();
        }
        const res = (await this.conn.xreadgroup("GROUP", this.spec.name, this.opts.instance, "COUNT", 50, "BLOCK", this.opts.blockMs, "STREAMS", this.opts.stream, ">")) as [string, Entry[]][] | null;
        for (const [, entries] of res ?? []) for (const e of entries) await this.process(e);
      } catch (err) {
        if (this.stopped) break;
        this.opts.log.error({ consumer: this.spec.name, err: String((err as Error).message ?? err) }, "consumer loop error");
        await new Promise((r) => setTimeout(r, 500));
      }
    }
  }

  private async drainOwnPending(): Promise<void> {
    for (;;) {
      const res = (await this.conn.xreadgroup("GROUP", this.spec.name, this.opts.instance, "COUNT", 50, "STREAMS", this.opts.stream, "0")) as [string, Entry[]][] | null;
      const entries = res?.[0]?.[1] ?? [];
      if (entries.length === 0) return;
      for (const e of entries) await this.process(e);
      if (this.stopped) return;
    }
  }

  private async reclaimIdle(): Promise<void> {
    let cursor = "0-0";
    do {
      const r = (await this.conn.xautoclaim(this.opts.stream, this.spec.name, this.opts.instance, this.opts.claimIdleMs, cursor, "COUNT", 50)) as [string, Entry[], string[]?];
      cursor = r[0];
      for (const e of r[1]) if (e && e[1]) await this.process(e);
    } while (cursor !== "0-0" && !this.stopped);
  }

  private async deliveries(entryId: string): Promise<number> {
    const p = (await this.conn.xpending(this.opts.stream, this.spec.name, entryId, entryId, 1)) as [string, string, number, number][];
    return p[0]?.[3] ?? 1;
  }

  private async process([entryId, fields]: Entry): Promise<void> {
    let parsed: ReturnType<typeof toEvent>;
    try {
      parsed = toEvent(fields);
    } catch (err) {
      await this.deadLetter(entryId, null, { fields }, `unparseable event: ${(err as Error).message}`, await this.deliveries(entryId));
      return;
    }
    const { event, target } = parsed;
    // Unknown type, no handler, or a targeted re-delivery for another consumer: nothing to do.
    if (!event || !this.spec.handlers[event.type] || (target && target !== this.spec.name)) {
      await this.conn.xack(this.opts.stream, this.spec.name, entryId);
      return;
    }
    const handler = this.spec.handlers[event.type]!;
    let applied = false;
    try {
      await this.db.$transaction(async (tx) => {
        const inserted = await tx.processedEvent.createMany({ data: [{ consumer: this.spec.name, eventId: event.id }], skipDuplicates: true });
        if (inserted.count === 0) return; // already handled: duplicate delivery or replay
        await handler(tx, event);
        applied = true;
      });
    } catch (err) {
      const n = await this.deliveries(entryId);
      const message = String((err as Error).message ?? err).slice(0, 2000);
      if (n >= this.opts.maxDeliveries) {
        await this.deadLetter(entryId, event.id, { event }, message, n);
      } else {
        this.opts.log.warn({ consumer: this.spec.name, eventId: event.id, type: event.type, deliveries: n, err: message }, "event handler failed; will retry");
      }
      return; // not acknowledged: retried after claimIdleMs
    }
    if (applied) await this.spec.afterCommit?.[event.type]?.(event);
    await this.opts.beforeAck?.(event);
    await this.conn.xack(this.opts.stream, this.spec.name, entryId);
  }

  private async deadLetter(entryId: string, eventId: string | null, payload: object, error: string, attempts: number): Promise<void> {
    // A crash between the insert and XACK re-delivers the entry: do not create a second open row.
    const open = eventId ? await this.db.deadLetter.findFirst({ where: { consumer: this.spec.name, eventId, resolvedAt: null }, select: { id: true } }) : null;
    if (!open) await this.db.deadLetter.create({ data: { consumer: this.spec.name, eventId, payload: payload as Prisma.InputJsonValue, error, attempts } });
    await this.conn.xack(this.opts.stream, this.spec.name, entryId);
    this.opts.log.error({ consumer: this.spec.name, eventId, attempts }, "event moved to dead letters");
  }
}
