/**
 * Readiness failure path with the REAL drivers (Prisma + ioredis) pointed at
 * closed ports. No fakes. Runs without Docker. The success path and the live
 * stop/start of Postgres are covered by test/server.int.test.ts and
 * Docker-free readiness verification via pnpm dev:local:api and /readyz.
 */
import { afterAll, describe, expect, it } from "vitest";
import { Redis } from "ioredis";
import { createDb, pingDb } from "@nmh/db";
import { Readiness } from "@nmh/contracts";
import { buildApp } from "./app.ts";

const db = createDb({ databaseUrl: "postgresql://nmh:x@127.0.0.1:1/nmh?connect_timeout=2" });
const redis = new Redis("redis://127.0.0.1:1", { lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 0, retryStrategy: () => null });
redis.on("error", () => undefined);

afterAll(async () => {
  await db.$disconnect();
  redis.disconnect();
});

describe("readiness with real drivers and unreachable services", () => {
  it("reports 503 with both checks failed", async () => {
    await redis.connect().catch(() => undefined);
    const app = await buildApp({
      version: "test",
      docs: false,
      probeTimeoutMs: 5000,
      probes: { database: () => pingDb(db), redis: async () => void (await redis.ping()) },
    });
    const res = await app.inject({ method: "GET", url: "/readyz" });
    await app.close();
    expect(res.statusCode).toBe(503);
    const body = Readiness.parse(res.json());
    expect(body.checks.database.ok).toBe(false);
    expect(body.checks.redis.ok).toBe(false);
    expect(res.body).not.toMatch(/nmh:x|127\.0\.0\.1/);
  }, 20_000);
});
