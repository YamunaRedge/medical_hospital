/**
 * Background worker entrypoint (second process, BUILD_PROMPT §3): outbox relay, stream
 * consumers and BullMQ workers. Connects as nmh_jobs (JOBS_DATABASE_URL).
 * Usage: node dist/worker.js   (dev: pnpm --filter @nmh/api dev:worker)
 */
import { hostname } from "node:os";
import { fileURLToPath } from "node:url";
import pino from "pino";
import { Redis } from "ioredis";
import { loadWorkerEnv } from "@nmh/config/env";
import { createDb } from "@nmh/db";
import { LOG_REDACT_PATHS } from "./app.ts";
import { defaultConfig } from "./config.ts";
import { bullConnection, createJobsApi, streamNames } from "./jobs/queues.ts";
import { adaptersFrom, keysFrom } from "./runtime.ts";
import { ensureTemplates } from "./services/bootstrap.ts";
import { startWorkerRuntime } from "./worker-runtime.ts";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));

async function main() {
  const env = loadWorkerEnv(`${repoRoot}.env`);
  const log = pino({ level: env.LOG_LEVEL, redact: { paths: LOG_REDACT_PATHS, censor: "[redacted]" }, base: { service: "nmh-worker" } });
  const db = createDb({ databaseUrl: env.JOBS_DATABASE_URL, onLog: (level, entry) => log[level === "error" ? "debug" : "warn"]({ db: entry }, "database client message") });
  const redis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: 3 });
  const bull = bullConnection(env.REDIS_URL);
  const config = defaultConfig(env);
  const names = streamNames(config.redisPrefix);
  const jobs = createJobsApi(db, redis, bull, names);
  await ensureTemplates(db);

  const runtime = await startWorkerRuntime({
    db,
    redis,
    bull,
    names,
    adapters: adaptersFrom(env, log),
    jobs,
    log,
    // Stable per host: after a restart this instance first finishes its own unacknowledged entries.
    instance: `worker-${hostname()}`,
    prefix: config.redisPrefix,
    sites: [env.PUBLIC_HOSPITAL_URL, env.PUBLIC_COLLEGE_URL],
    revalidateKey: keysFrom(env).revalidate,
  });

  const shutdown = async (signal: string) => {
    log.info({ signal }, "worker shutting down");
    await runtime.stop();
    await jobs.close();
    await Promise.allSettled([db.$disconnect(), redis.quit(), bull.quit()]);
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
