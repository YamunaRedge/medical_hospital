/**
 * Outbox -> Redis stream -> idempotent consumer -> BullMQ -> channel adapter, all real:
 *  - exactly once: one event = one Message = one send
 *  - replay: re-publishing the same event (relay re-run, duplicate XADD) changes nothing
 *  - restart: a crash after COMMIT but before XACK; the restarted worker finds the entry in its
 *    pending list, sees ProcessedEvent, acknowledges, and does not act twice
 *  - an event committed while the worker is down is delivered when it comes back
 *  - poison events go to DeadLetter after N deliveries; admin retry re-delivers to that consumer
 *  - BullMQ retries transient send failures with backoff; permanent ones are dead-lettered
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { StreamConsumer } from "../src/events/consumer.ts";
import { relayOnce } from "../src/events/relay.ts";
import { bullConnection, streamNames } from "../src/jobs/queues.ts";
import { startWorkerRuntime, type WorkerRuntime } from "../src/worker-runtime.ts";
import { AdapterRegistry } from "@nmh/notify";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("outbox");
let adminC: Client;
const names = () => streamNames(h.prefix);
const workerBull = () => bullConnection(h.env.REDIS_URL);
const log = { info: () => undefined, warn: () => undefined, error: () => undefined };
// The worker's own log goes into the captured log, so the secrets grep covers worker output too.
let workerLog: ReturnType<Harness["logger"]>;

async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, timeoutMs = 20_000): Promise<T> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 100));
  }
}

async function startWorker(extra: Partial<Parameters<typeof startWorkerRuntime>[0]> = {}): Promise<WorkerRuntime & { bull: ReturnType<typeof workerBull> }> {
  const bull = workerBull();
  const rt = await startWorkerRuntime({
    db: h.jobsDb,
    redis: h.redis,
    bull,
    names: names(),
    adapters: new AdapterRegistry(h.memory),
    jobs: h.deps.jobs,
    log: workerLog,
    instance: `test-${h.tag}`,
    relayIntervalMs: 100,
    consumer: { blockMs: 200, claimIdleMs: 300, maxDeliveries: 3, ...extra.consumer },
    sweepEveryMs: 60_000,
    onlyAggregates: () => [...h.track.users],
    prefix: h.prefix,
    revalidateKey: h.deps.keys.revalidate,
    periodicEveryMs: 0,
    ...extra,
  });
  return Object.assign(rt, { bull });
}
async function stopWorker(w: Awaited<ReturnType<typeof startWorker>>) {
  await w.stop();
  w.bull.disconnect();
}

/** Creates a staff account through the API (-> user.created event) and returns its id + email. */
async function createAccount(): Promise<{ id: string; email: string }> {
  const email = `w${h.tag}${Math.random().toString(36).slice(2, 8)}@test.invalid`;
  const r = await adminC.post("/v1/admin/users", { displayName: "Worker Test", email, password: h.secret(`Pw-${h.tag}-outbox-1`), roles: ["reception"], preferredLocale: "te" });
  expect(r.statusCode).toBe(201);
  const id = r.json<{ id: string }>().id;
  h.track.users.add(id);
  return { id, email };
}
const sentTo = (email: string) => h.memory.email.sent.filter((m) => m.to === email);

beforeAll(async () => {
  await h.start();
  workerLog = h.logger();
  const admin = await h.createStaff(["admin"]);
  adminC = await h.login(admin, "portal_admin");
});
afterAll(async () => {
  h.checkLogs();
  await h.stop();
});

describe("outbox delivery", () => {
  it("exactly once: one event -> one Message -> one send (Telugu welcome email)", async () => {
    const w = await startWorker();
    try {
      const { id, email } = await createAccount();
      const ev = await h.db.outboxEvent.findFirstOrThrow({ where: { type: "user.created", aggregateId: id } });
      await until("email sent", async () => sentTo(email).length === 1);
      await until("message marked sent", () => h.db.message.findFirst({ where: { sourceEventId: ev.id, status: "sent" } }));
      expect(sentTo(email)[0]!.body).toContain("నారాయణ పోర్టల్");
      expect(await h.db.message.count({ where: { sourceEventId: ev.id } })).toBe(1);
      expect(await h.db.processedEvent.count({ where: { consumer: "notify", eventId: ev.id } })).toBe(1);
      expect((await h.db.outboxEvent.findUniqueOrThrow({ where: { id: ev.id } })).publishedAt).not.toBeNull();

      // replay 1: the relay publishes the same row again
      await h.db.outboxEvent.update({ where: { id: ev.id }, data: { publishedAt: null } });
      // replay 2: a raw duplicate on the stream
      const { eventFields } = await import("../src/jobs/queues.ts");
      await h.redis.xadd(names().events, "*", ...eventFields(ev));
      await until("re-published", async () => (await h.db.outboxEvent.findUniqueOrThrow({ where: { id: ev.id } })).publishedAt !== null);
      await new Promise((r) => setTimeout(r, 1_500));
      expect(sentTo(email)).toHaveLength(1);
      expect(await h.db.message.count({ where: { sourceEventId: ev.id } })).toBe(1);
      const pending = (await h.redis.xpending(names().events, "notify")) as [number, ...unknown[]];
      expect(pending[0]).toBe(0);
    } finally {
      await stopWorker(w);
    }
  });

  it("an event committed while the worker is down is delivered when it starts", async () => {
    const { id, email } = await createAccount();
    expect(await h.db.outboxEvent.count({ where: { aggregateId: id, publishedAt: null } })).toBe(1);
    const w = await startWorker();
    try {
      await until("email sent after start", async () => sentTo(email).length === 1);
    } finally {
      await stopWorker(w);
    }
  });

  it("crash after COMMIT, before XACK: the restarted worker acknowledges without acting twice", async () => {
    let crashes = 0;
    const crashing = await startWorker({
      consumer: {
        beforeAck: async () => {
          crashes++;
          throw new Error("simulated crash before XACK");
        },
      },
    });
    let email = "";
    let eventId = "";
    try {
      const acct = await createAccount();
      email = acct.email;
      eventId = (await h.db.outboxEvent.findFirstOrThrow({ where: { aggregateId: acct.id } })).id;
      await until("handled once", async () => crashes >= 1);
      const pending = (await h.redis.xpending(names().events, "notify")) as [number, ...unknown[]];
      expect(pending[0]).toBeGreaterThanOrEqual(1); // never acknowledged
    } finally {
      await stopWorker(crashing);
    }
    const restarted = await startWorker();
    try {
      await until("pending list drained", async () => ((await h.redis.xpending(names().events, "notify")) as [number])[0] === 0);
      await until("sent", async () => sentTo(email).length >= 1);
      await new Promise((r) => setTimeout(r, 800));
      expect(sentTo(email)).toHaveLength(1);
      expect(await h.db.message.count({ where: { sourceEventId: eventId } })).toBe(1);
      expect(await h.db.processedEvent.count({ where: { consumer: "notify", eventId } })).toBe(1);
    } finally {
      await stopWorker(restarted);
    }
  });
});

describe("dead letters", () => {
  it("a poison event is dead-lettered after N deliveries; admin retry re-delivers it to that consumer only", async () => {
    const consumerName = `poison-${h.tag}`;
    let fail = true;
    let handled = 0;
    const flagKey = `TEST_${h.tag.toUpperCase()}_DLQ`;
    h.track.flags.add(flagKey);
    const c = new StreamConsumer(
      h.jobsDb,
      h.redis,
      {
        name: consumerName,
        handlers: {
          "flag.changed": async () => {
            if (fail) throw new Error("handler exploded");
            handled++;
          },
        },
      },
      { stream: names().events, instance: `dlq-${h.tag}`, blockMs: 200, claimIdleMs: 200, maxDeliveries: 3, log },
    );
    await c.start();
    try {
      expect((await adminC.put(`/v1/admin/flags/${flagKey}`, { enabled: true })).statusCode).toBe(200);
      await relayOnce(h.db, h.redis, names().events, 100, [flagKey]);
      const dl = await until("dead letter", () => h.db.deadLetter.findFirst({ where: { consumer: consumerName } }), 30_000);
      h.track.deadLetters.add(dl.id);
      expect(dl.attempts).toBe(3);
      expect(dl.error).toContain("handler exploded");
      expect(((await h.redis.xpending(names().events, consumerName)) as [number])[0]).toBe(0);

      fail = false;
      expect((await adminC.post(`/v1/admin/dead-letters/${dl.id}/retry`)).statusCode).toBe(200);
      await until("re-delivered and handled", async () => handled === 1);
      expect(await h.db.processedEvent.count({ where: { consumer: consumerName, eventId: dl.eventId! } })).toBe(1);
      expect((await h.db.deadLetter.findUniqueOrThrow({ where: { id: dl.id } })).resolvedAt).not.toBeNull();
      expect(await h.auditRows({ action: "deadletter.retry", entityId: dl.id })).toHaveLength(1);
    } finally {
      await c.stop();
      await h.db.processedEvent.deleteMany({ where: { consumer: consumerName } });
      await h.redis.xgroup("DESTROY", names().events, consumerName).catch(() => undefined);
    }
  });
});

describe("patient preferences", () => {
  it("opted-out channel -> suppressed (not sent); inside quiet hours -> delayed, still queued", async () => {
    const mobile = h.uniqueMobile();
    const p = await h.db.patient.create({ data: { uhid: `NMH-2026-${String(Date.now() % 1_000_000).padStart(6, "0")}`, name: `Pref ${h.tag}`, mobile, mock: true } });
    const w = await startWorker();
    try {
      await h.db.notificationPreference.create({ data: { patientId: p.id, channel: "sms", optedOut: true } });
      // quiet hours covering the whole day except one minute, so "now" is always inside
      await h.db.notificationPreference.create({ data: { patientId: p.id, channel: "whatsapp", quietStart: 0, quietEnd: 1439 } });
      const sms = await h.db.message.create({ data: { channel: "sms", patientId: p.id, toAddress: mobile, locale: "te", body: "test", sourceEventId: `pref-${h.tag}-1` } });
      const wa = await h.db.message.create({ data: { channel: "whatsapp", patientId: p.id, toAddress: mobile, locale: "te", body: "test", sourceEventId: `pref-${h.tag}-2` } });
      await h.deps.jobs.enqueueMessage(sms.id);
      await h.deps.jobs.enqueueMessage(wa.id);
      await until("suppressed", () => h.db.message.findFirst({ where: { id: sms.id, status: "suppressed" } }));
      await new Promise((r) => setTimeout(r, 800));
      expect((await h.db.message.findUniqueOrThrow({ where: { id: wa.id } })).status).toBe("queued");
      expect(h.memory.sms.sent.filter((m) => m.to === mobile)).toHaveLength(0);
      expect(h.memory.whatsapp.sent.filter((m) => m.to === mobile)).toHaveLength(0);
      const { Queue } = await import("bullmq");
      const q = new Queue("notifications", { connection: h.bull, prefix: names().bullPrefix });
      expect(await q.getJobState(wa.id)).toBe("delayed");
      await q.close();
    } finally {
      await stopWorker(w);
      await h.db.message.deleteMany({ where: { patientId: p.id } });
      await h.db.notificationPreference.deleteMany({ where: { patientId: p.id } });
      await h.jobsDb.$transaction([h.jobsDb.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`), h.jobsDb.patient.delete({ where: { id: p.id } })]);
    }
  });
});

describe("lost enqueue (crash between COMMIT and queue.add)", () => {
  it("the sweeper sends a Message that is queued but has no job, and one whose old job already finished", async () => {
    const w = await startWorker({ sweepEveryMs: 300 });
    try {
      const old = new Date(Date.now() - 60_000);
      const orphan = await h.db.message.create({ data: { channel: "email", toAddress: `sweep-a-${h.tag}@test.invalid`, locale: "en", body: "orphan", status: "queued", sourceEventId: `sweep-${h.tag}-a`, createdAt: old } });
      await until("orphan sent by the sweeper", () => h.db.message.findFirst({ where: { id: orphan.id, status: "sent" } }));

      // A message whose earlier job COMPLETED (kept by BullMQ) but which is queued again:
      // a plain add() with the same jobId would be a silent no-op.
      const stale = await h.db.message.create({ data: { channel: "email", toAddress: `sweep-b-${h.tag}@test.invalid`, locale: "en", body: "stale", status: "sent", sourceEventId: `sweep-${h.tag}-b`, createdAt: old } });
      await h.deps.jobs.enqueueMessage(stale.id); // worker skips it (already sent) -> job completes
      await new Promise((r) => setTimeout(r, 500));
      await h.db.message.update({ where: { id: stale.id }, data: { status: "queued" } });
      await until("stale message re-sent", () => h.db.message.findFirst({ where: { id: stale.id, status: "sent" } }));
      expect(h.memory.email.sent.filter((m) => m.to === `sweep-b-${h.tag}@test.invalid`)).toHaveLength(1);
      expect(h.memory.email.sent.filter((m) => m.to === `sweep-a-${h.tag}@test.invalid`)).toHaveLength(1);
    } finally {
      await stopWorker(w);
    }
  });
});

describe("stream trimming", () => {
  it("never trims entries a consumer group still has pending", async () => {
    const { trimStream } = await import("../src/events/relay.ts");
    const stream = `${h.prefix}trimtest`;
    await h.redis.xgroup("CREATE", stream, "g", "0", "MKSTREAM");
    for (let i = 0; i < 5; i++) await h.redis.xadd(stream, "*", "n", String(i));
    const read = (await h.redis.xreadgroup("GROUP", "g", "c", "COUNT", 5, "STREAMS", stream, ">")) as [string, [string, string[]][]][];
    const ids = read[0]![1].map((e) => e[0]);
    await h.redis.xack(stream, "g", ids[0]!, ids[1]!); // 3 still pending
    await trimStream(h.redis, stream);
    expect(await h.redis.xlen(stream)).toBe(3);
    const pending = (await h.redis.xpending(stream, "g")) as [number, string];
    expect(pending[0]).toBe(3);
    expect(pending[1]).toBe(ids[2]);
  });
});

describe("BullMQ sending", () => {
  it("transient failures are retried with backoff until sent", async () => {
    const w = await startWorker();
    try {
      h.memory.email.failNext(2);
      const { id, email } = await createAccount();
      await until("sent after retries", async () => sentTo(email).length === 1);
      const ev = await h.db.outboxEvent.findFirstOrThrow({ where: { aggregateId: id } });
      const m = await until("message sent", () => h.db.message.findFirst({ where: { sourceEventId: ev.id, status: "sent" } }));
      expect(m.attempts).toBe(3);
    } finally {
      await stopWorker(w);
    }
  });

  it("a permanent failure is dead at once and dead-lettered; admin retry sends it", async () => {
    const w = await startWorker();
    try {
      h.memory.email.failNext(1, true);
      const { id, email } = await createAccount();
      const ev = await until("event", () => h.db.outboxEvent.findFirst({ where: { aggregateId: id } }));
      const m = await until("message dead", () => h.db.message.findFirst({ where: { sourceEventId: ev.id, status: "dead" } }));
      expect(m.attempts).toBe(1);
      const dl = await until("dead letter", () => h.db.deadLetter.findFirst({ where: { jobName: "notify.send", payload: { equals: { messageId: m.id } } } }));
      h.track.deadLetters.add(dl.id);
      expect(sentTo(email)).toHaveLength(0);
      expect((await adminC.post(`/v1/admin/dead-letters/${dl.id}/retry`)).statusCode).toBe(200);
      await until("sent after admin retry", async () => sentTo(email).length === 1);
    } finally {
      await stopWorker(w);
    }
  });
});
