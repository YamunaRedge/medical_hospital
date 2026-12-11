/** Starts the background side (outbox relay, stream consumers, BullMQ workers) in-process. */
import type { Redis } from "ioredis";
import type { PrismaClient } from "@nmh/db";
import type { AdapterRegistry } from "@nmh/notify";
import { StreamConsumer, type ConsumerOptions } from "./events/consumer.ts";
import { analyticsConsumer, nightlyRollup } from "./events/analytics.ts";
import { cacheConsumer, sseConsumer } from "./events/fanout.ts";
import { notifyConsumer } from "./events/notify.ts";
import { expireStaleIntents } from "./services/billing.ts";
import { scanNearExpiry } from "./services/pharmacy.ts";
import { OutboxRelay } from "./events/relay.ts";
import { startNotifyWorker } from "./jobs/notify-worker.ts";
import type { JobsApi, StreamNames } from "./jobs/queues.ts";

export interface WorkerRuntimeOptions {
  db: PrismaClient;
  redis: Redis;
  bull: Redis;
  names: StreamNames;
  adapters: AdapterRegistry;
  jobs: JobsApi;
  log: { warn(o: object, m: string): void; error(o: object, m: string): void; info(o: object, m: string): void };
  instance: string;
  relayIntervalMs?: number;
  consumer?: Partial<Pick<ConsumerOptions, "blockMs" | "claimIdleMs" | "maxDeliveries" | "beforeAck">>;
  sweepEveryMs?: number;
  /** Tests only: relay just these aggregates' events, or just events created after a moment. */
  onlyAggregates?: () => string[];
  createdAfter?: Date;
  /** Redis key prefix (cache tags, alert channels). */
  prefix: string;
  /** Public sites told to revalidate after a publish, and the key that signs that call. */
  sites?: string[];
  revalidateKey: Buffer;
  fetchImpl?: typeof fetch;
  /** Periodic jobs (near-expiry scan, intent expiry, nightly rollup). 0 turns them off (tests). */
  periodicEveryMs?: number;
}

export interface WorkerRuntime {
  relay: OutboxRelay;
  consumers: StreamConsumer[];
  stop(): Promise<void>;
}

export async function startWorkerRuntime(o: WorkerRuntimeOptions): Promise<WorkerRuntime> {
  const relay = new OutboxRelay(o.db, o.redis, o.names.events, {
    intervalMs: o.relayIntervalMs ?? 500,
    onError: (err) => o.log.error({ err: String((err as Error).message ?? err) }, "outbox relay error"),
    onlyAggregates: o.onlyAggregates,
    createdAfter: o.createdAfter,
  });
  const opts = {
    stream: o.names.events,
    instance: o.instance,
    blockMs: o.consumer?.blockMs ?? 2_000,
    claimIdleMs: o.consumer?.claimIdleMs ?? 30_000,
    maxDeliveries: o.consumer?.maxDeliveries ?? 5,
    beforeAck: o.consumer?.beforeAck,
    log: o.log,
  };
  const fan = { redis: o.redis, prefix: o.prefix, sites: o.sites ?? [], revalidateKey: o.revalidateKey, fetchImpl: o.fetchImpl, log: o.log };
  const consumers = [notifyConsumer(o.db, o.jobs), analyticsConsumer(), cacheConsumer(fan), sseConsumer(fan)].map((spec) => new StreamConsumer(o.db, o.redis, spec, opts));
  const notify = startNotifyWorker({ db: o.db, bull: o.bull, prefix: o.names.bullPrefix, adapters: o.adapters, jobs: o.jobs, log: o.log, sweepEveryMs: o.sweepEveryMs });
  for (const c of consumers) await c.start();
  relay.start();
  const every = o.periodicEveryMs ?? 10 * 60_000;
  const periodic = async () => {
    const now = new Date();
    const today = new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const yesterday = new Date(now.getTime() + 5.5 * 3600_000 - 86_400_000).toISOString().slice(0, 10);
    try {
      await expireStaleIntents(o.db, now);
      await scanNearExpiry(o.db, now);
      await nightlyRollup(o.db, yesterday);
      await nightlyRollup(o.db, today);
    } catch (err) {
      o.log.error({ err: String((err as Error).message ?? err) }, "periodic job failed");
    }
  };
  const timer = every > 0 ? setInterval(() => void periodic(), every) : null;
  o.log.info({ instance: o.instance, consumers: consumers.map((c) => c.group) }, "worker started");
  return {
    relay,
    consumers,
    async stop() {
      if (timer) clearInterval(timer);
      await relay.stop();
      await Promise.all(consumers.map((c) => c.stop()));
      await notify.stop();
    },
  };
}
