import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Redis } from "ioredis";
import { loadApiEnv } from "@nmh/config/env";
import { createDb, evaluatePrivileges, pingDb, readPrivilegeFacts } from "@nmh/db";
import { buildApp, LOG_REDACT_PATHS, LOG_SERIALIZERS } from "./app.ts";
import { buildDeps } from "./runtime.ts";
import { ensureTemplates, syncRbac } from "./services/bootstrap.ts";
import { ensureSynonyms } from "./services/search.ts";

const repoRoot = fileURLToPath(new URL("../../../", import.meta.url));
const pkg = JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8")) as { version: string };

async function main() {
  // Validates API keys only and strips owner/compose secrets from process.env (least privilege).
  const env = loadApiEnv(`${repoRoot}.env`);

  // Prisma events are sanitised (no host, no argument values) and routed into pino once the app exists.
  const dbLog: { sink?: (level: "warn" | "error", entry: object) => void } = {};
  const db = createDb({ databaseUrl: env.DATABASE_URL, onLog: (level, entry) => dbLog.sink?.(level, { db: entry }) });
  const redis = new Redis(env.REDIS_URL, {
    lazyConnect: true,
    enableOfflineQueue: false, // fail fast while Redis is down instead of queueing
    maxRetriesPerRequest: 1,
    connectTimeout: 2000,
    retryStrategy: (times) => Math.min(times * 200, 2000), // keep reconnecting forever
  });
  redis.on("error", () => {
    /* surfaced through /readyz; avoid log spam on every reconnect attempt */
  });
  redis.connect().catch(() => undefined);

  const logRef: { info: (o: object, m?: string) => void } = { info: () => undefined };
  const deps = buildDeps(env, db, redis, { info: (o, m) => logRef.info(o, m) });

  const app = await buildApp({
    version: pkg.version,
    docs: env.API_DOCS_ENABLED,
    trustProxy: env.TRUST_PROXY,
    logger: {
      level: env.LOG_LEVEL,
      redact: { paths: LOG_REDACT_PATHS, censor: "[redacted]" },
      serializers: LOG_SERIALIZERS,
    },
    probes: {
      database: () => pingDb(db),
      redis: async () => {
        const pong = await redis.ping();
        if (pong !== "PONG") throw Object.assign(new Error("bad ping"), { code: "BAD_PING" });
      },
    },
    deps,
  });
  logRef.info = (o, m) => app.log.info(o, m);

  // Connection errors also surface through /readyz, so keep them at debug to avoid log floods.
  dbLog.sink = (level, entry) => (level === "error" ? app.log.debug(entry, "database client error") : app.log.warn(entry, "database client warning"));

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "shutting down");
    await app.close();
    await Promise.allSettled([deps.jobs.close(), db.$disconnect(), redis.quit(), deps.bull.quit()]);
    process.exit(signal === "PRIVILEGE_CHECK" ? 1 : 0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  await app.listen({ host: env.API_HOST, port: env.API_PORT });

  // Least privilege is checked against the live database, not just the config. If the
  // database is not reachable yet, keep retrying in the background (readyz reports 503 meanwhile).
  const guardPrivileges = async (): Promise<void> => {
    try {
      const verdict = evaluatePrivileges(await readPrivilegeFacts(db));
      if (!verdict.ok) {
        app.log.fatal({ reason: verdict.reason }, "refusing to run with excessive database privileges");
        await shutdown("PRIVILEGE_CHECK");
        return;
      }
      app.log.info("database privilege check passed");
      const rbac = await syncRbac(db);
      const templates = await ensureTemplates(db);
      await ensureSynonyms(db);
      app.log.info({ ...rbac, templatesCreated: templates }, "rbac and templates in sync");
      if (env.NODE_ENV !== "production") await deps.storage.ensureBuckets().catch((e: Error) => app.log.warn({ err: e.message }, "could not prepare storage buckets"));
    } catch {
      setTimeout(() => void guardPrivileges(), 5000).unref();
    }
  };
  void guardPrivileges();
}

main().catch((err: unknown) => {
  // Env errors list keys and reasons only; values are never printed.
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
