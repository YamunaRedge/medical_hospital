/**
 * BullMQ queues shared by the API (status, retry) and the worker (processing).
 * BullMQ needs its own Redis connection with maxRetriesPerRequest = null.
 */
import { Queue } from "bullmq";
import { Redis } from "ioredis";
import type { PrismaClient } from "@nmh/db";

export const NOTIFY_QUEUE = "notifications";
export const NOTIFY_JOB = "notify.send";

export interface StreamNames {
  /** Redis stream the outbox relay publishes to. */
  events: string;
  /** BullMQ key prefix. */
  bullPrefix: string;
}

export function streamNames(redisPrefix: string): StreamNames {
  return { events: `${redisPrefix}events`, bullPrefix: `${redisPrefix}bull` };
}

export function bullConnection(redisUrl: string): Redis {
  return new Redis(redisUrl, { maxRetriesPerRequest: null, enableReadyCheck: true, lazyConnect: false });
}

/** Notification jobs: 5 tries with exponential backoff (5 s, 10 s, 20 s, 40 s). */
export const NOTIFY_JOB_OPTS = { attempts: 5, backoff: { type: "exponential", delay: 5_000 }, removeOnComplete: 1_000, removeOnFail: 5_000 } as const;

export interface JobsApi {
  enqueueMessage(messageId: string, opts?: { delayMs?: number; jobId?: string }): Promise<void>;
  status(): Promise<{
    outbox: { unpublished: number; oldestUnpublishedAt: string | null };
    queues: { name: string; waiting: number; active: number; delayed: number; failed: number; completed: number }[];
    deadLettersOpen: number;
  }>;
  /** Re-run a dead letter: re-queue its message job, or re-deliver its event to the one consumer that failed. */
  retryDeadLetter(d: { consumer: string; eventId: string | null; jobName: string | null; payload: unknown }): Promise<void>;
  close(): Promise<void>;
}

export function createJobsApi(db: PrismaClient, redis: Redis, bull: Redis, names: StreamNames, opts: { backoffMs?: number } = {}): JobsApi {
  const jobOpts = { ...NOTIFY_JOB_OPTS, backoff: { type: "exponential", delay: opts.backoffMs ?? NOTIFY_JOB_OPTS.backoff.delay } };
  const queue = new Queue(NOTIFY_QUEUE, { connection: bull, prefix: names.bullPrefix });
  return {
    async enqueueMessage(messageId, o) {
      // jobId = message id: enqueuing the same message twice is a no-op while the job is live.
      // A finished job kept for inspection (completed/failed) would make add() a silent no-op,
      // so it is removed first; the worker re-checks Message.status before sending anything.
      const jobId = o?.jobId ?? messageId;
      const existing = await queue.getJob(jobId);
      if (existing && ((await existing.isFailed()) || (await existing.isCompleted()))) await existing.remove().catch(() => undefined);
      await queue.add(NOTIFY_JOB, { messageId }, { ...jobOpts, jobId, delay: o?.delayMs });
    },
    async status() {
      const [unpublished, oldest, counts, open] = await Promise.all([
        db.outboxEvent.count({ where: { publishedAt: null } }),
        db.outboxEvent.findFirst({ where: { publishedAt: null }, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
        queue.getJobCounts("waiting", "active", "delayed", "failed", "completed"),
        db.deadLetter.count({ where: { resolvedAt: null } }),
      ]);
      return {
        outbox: { unpublished, oldestUnpublishedAt: oldest?.createdAt.toISOString() ?? null },
        queues: [{ name: NOTIFY_QUEUE, waiting: counts.waiting ?? 0, active: counts.active ?? 0, delayed: counts.delayed ?? 0, failed: counts.failed ?? 0, completed: counts.completed ?? 0 }],
        deadLettersOpen: open,
      };
    },
    async retryDeadLetter(d) {
      if (d.jobName === NOTIFY_JOB) {
        const messageId = (d.payload as { messageId?: string }).messageId;
        if (!messageId) throw new Error("dead letter has no messageId");
        await db.message.update({ where: { id: messageId }, data: { status: "queued", lastError: null } });
        await queue.add(NOTIFY_JOB, { messageId }, { ...jobOpts, jobId: `${messageId}:retry:${Date.now()}` });
        return;
      }
      if (!d.eventId) throw new Error("dead letter has neither a job nor an event");
      const e = await db.outboxEvent.findUnique({ where: { id: d.eventId } });
      if (!e) throw new Error("event no longer exists");
      // Targeted re-delivery: only the consumer that failed handles it; others ignore it.
      await redis.xadd(names.events, "*", ...eventFields(e), "target", d.consumer);
    },
    async close() {
      await queue.close();
    },
  };
}

export function eventFields(e: { id: string; type: string; aggregateType: string; aggregateId: string; payload: unknown; createdAt: Date }): string[] {
  return ["id", e.id, "type", e.type, "aggregateType", e.aggregateType, "aggregateId", e.aggregateId, "payload", JSON.stringify(e.payload), "createdAt", e.createdAt.toISOString()];
}
