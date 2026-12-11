/**
 * BullMQ worker for the notifications queue: sends one Message through its channel adapter.
 *  - already sent / suppressed / dead: no-op (jobs may run twice; the Message status decides)
 *  - patient opted out of the channel: "suppressed"
 *  - inside the patient's quiet hours (Asia/Kolkata): delayed until the window ends
 *  - transient failure: retried with exponential backoff (NOTIFY_JOB_OPTS); after the last
 *    attempt the Message is "dead" and a DeadLetter row appears in admin
 *  - permanent failure (PermanentSendError): dead at once, no retries
 */
import { DelayedError, UnrecoverableError, Worker, type Job } from "bullmq";
import type { Redis } from "ioredis";
import type { Prisma, PrismaClient } from "@nmh/db";
import { inQuietHours, PermanentSendError, type AdapterRegistry } from "@nmh/notify";
import { EMAIL_SUBJECTS } from "../services/templates.ts";
import { NOTIFY_JOB, NOTIFY_QUEUE, type JobsApi } from "./queues.ts";

export interface NotifyWorkerOptions {
  db: PrismaClient;
  bull: Redis;
  prefix: string;
  adapters: AdapterRegistry;
  jobs: JobsApi;
  log: { warn(o: object, m: string): void; error(o: object, m: string): void };
  now?: () => Date;
  concurrency?: number;
  /** How often to re-enqueue Messages that are queued but have no job (lost enqueue). */
  sweepEveryMs?: number;
}

const minuteOfDayIst = (d: Date) => {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
  return Number(parts.find((p) => p.type === "hour")!.value) * 60 + Number(parts.find((p) => p.type === "minute")!.value);
};

async function deadLetter(db: PrismaClient, messageId: string, error: string, attempts: number) {
  await db.$transaction([
    db.message.update({ where: { id: messageId }, data: { status: "dead", lastError: error.slice(0, 300) } }),
    db.deadLetter.create({ data: { consumer: "notify.worker", jobName: NOTIFY_JOB, payload: { messageId } as Prisma.InputJsonValue, error: error.slice(0, 2000), attempts } }),
  ]);
}

export function startNotifyWorker(o: NotifyWorkerOptions): { worker: Worker; stop: () => Promise<void> } {
  const now = o.now ?? (() => new Date());

  const processor = async (job: Job<{ messageId: string }>, token?: string) => {
    const m = await o.db.message.findUnique({ where: { id: job.data.messageId } });
    if (!m || m.status !== "queued") return { skipped: m?.status ?? "missing" };

    if (m.patientId) {
      const pref = await o.db.notificationPreference.findUnique({ where: { patientId_channel: { patientId: m.patientId, channel: m.channel } } });
      if (pref?.optedOut) {
        await o.db.message.update({ where: { id: m.id }, data: { status: "suppressed", lastError: "opted out" } });
        return { suppressed: "opt-out" };
      }
      const minute = minuteOfDayIst(now());
      if (pref && inQuietHours(minute, pref.quietStart, pref.quietEnd)) {
        const end = pref.quietEnd!;
        const waitMin = (end - minute + 1440) % 1440 || 1440;
        await job.moveToDelayed(now().getTime() + waitMin * 60_000, token);
        throw new DelayedError();
      }
    }

    const subject = EMAIL_SUBJECTS[m.templateKey ?? ""]?.[m.locale];
    try {
      const r = await o.adapters.for(m.channel).send({ channel: m.channel, to: m.toAddress, body: m.body, subject, locale: m.locale, templateKey: m.templateKey ?? undefined });
      await o.db.message.update({ where: { id: m.id }, data: { status: "sent", providerId: r.providerId, sentAt: now(), attempts: { increment: 1 }, lastError: null } });
      return { providerId: r.providerId };
    } catch (err) {
      const message = String((err as Error).message ?? err);
      const updated = await o.db.message.update({ where: { id: m.id }, data: { attempts: { increment: 1 }, lastError: message.slice(0, 300) } });
      if (err instanceof PermanentSendError) {
        await deadLetter(o.db, m.id, message, updated.attempts);
        throw new UnrecoverableError(message);
      }
      throw err;
    }
  };

  const worker = new Worker(NOTIFY_QUEUE, processor, {
    connection: o.bull,
    prefix: o.prefix,
    concurrency: o.concurrency ?? 5,
  });

  worker.on("failed", (job, err) => {
    if (!job || err instanceof UnrecoverableError || err.name === "UnrecoverableError") return;
    const max = job.opts.attempts ?? 1;
    if (job.attemptsMade >= max) {
      void (async () => {
        const m = await o.db.message.findUnique({ where: { id: job.data.messageId }, select: { status: true, attempts: true } });
        if (m?.status === "queued") await deadLetter(o.db, job.data.messageId, `${err.message} (after ${job.attemptsMade} attempts)`, m.attempts);
      })().catch((e: Error) => o.log.error({ err: e.message }, "could not dead-letter message"));
    } else {
      o.log.warn({ messageId: job.data.messageId, attempt: job.attemptsMade, err: err.message }, "message send failed; will retry");
    }
  });
  worker.on("error", (err) => o.log.error({ err: err.message }, "notify worker error"));

  // Sweeper: Messages committed as queued whose enqueue was lost (crash between COMMIT and
  // queue.add) are enqueued again. jobId = message id, so this never duplicates a live job.
  const sweep = setInterval(() => {
    void (async () => {
      const stale = await o.db.message.findMany({
        where: { status: "queued", createdAt: { lt: new Date(now().getTime() - 10_000) }, OR: [{ scheduledFor: null }, { scheduledFor: { lte: now() } }], sourceEventId: { not: { startsWith: "otp:" } } },
        select: { id: true },
        take: 200,
      });
      for (const s of stale) await o.jobs.enqueueMessage(s.id);
    })().catch((e: Error) => o.log.error({ err: e.message }, "message sweep failed"));
  }, o.sweepEveryMs ?? 30_000);
  sweep.unref();

  return {
    worker,
    stop: async () => {
      clearInterval(sweep);
      await worker.close();
    },
  };
}
