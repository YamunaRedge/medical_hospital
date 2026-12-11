/**
 * Integration harness: the real app (in-process, fastify.inject) against the REAL Postgres,
 * Redis and MinIO from docker-compose. Each harness gets:
 *  - a per-run Redis prefix (rate limits, OTP counters, streams, BullMQ) so runs never collide
 *  - a controllable clock (deps.now) for expiry tests
 *  - in-memory channel adapters (OTP codes are read from what was "sent")
 *  - captured pino logs at TRACE level; every secret the tests use is registered and the log
 *    is checked for it at the end (and written to .test-artifacts/ for the log grep step)
 *  - cleanup of every row it created (audit rows stay: the log is append-only by design)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { randomBytes, randomInt } from "node:crypto";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import { pino } from "pino";
import { Redis } from "ioredis";
import { parseApiEnv, type ApiEnv } from "@nmh/config/env";
import { createDb, PrismaClient, type Prisma } from "@nmh/db";
import { AdapterRegistry, MemoryAdapter } from "@nmh/notify";
import type { Portal, RoleKey } from "@nmh/contracts";
import { buildApp, LOG_REDACT_PATHS, LOG_SERIALIZERS } from "../src/app.ts";
import { defaultConfig, type AppConfig } from "../src/config.ts";
import type { Deps } from "../src/deps.ts";
import { bullConnection, createJobsApi, streamNames } from "../src/jobs/queues.ts";
import { hashPassword } from "../src/lib/password.ts";
import { EicarTestScanner } from "../src/lib/sniff.ts";
import { adaptersFrom, cipherFrom, keysFrom, paymentsFrom, storageFrom } from "../src/runtime.ts";
import { ensureTemplates, syncRbac } from "../src/services/bootstrap.ts";
import { ensureSynonyms } from "../src/services/search.ts";

export const artifactsDir = fileURLToPath(new URL("../.test-artifacts/", import.meta.url));

export interface HarnessOverrides {
  auth?: Partial<AppConfig["auth"]>;
  rateLimit?: Partial<AppConfig["rateLimit"]>;
  files?: Partial<AppConfig["files"]>;
  /** "real": the env's adapters (SMTP to Mailpit, dev inbox for SMS/WhatsApp) instead of in-memory ones. */
  adapters?: "memory" | "real";
  /** The development-only fixed sign-in code; off (null) unless a test is about demo mode. */
  demoOtp?: string;
}

export interface TestUser {
  id: string;
  username: string;
  email: string;
  password: string;
  roles: RoleKey[];
}

export class Harness {
  readonly tag = randomBytes(4).toString("hex");
  readonly logLines: string[] = [];
  readonly secrets = new Set<string>();
  readonly memory = { sms: new MemoryAdapter(), whatsapp: new MemoryAdapter(), email: new MemoryAdapter(), push: new MemoryAdapter() };
  readonly clock = { offsetMs: 0 };
  readonly env: ApiEnv;
  readonly db: PrismaClient;
  readonly jobsDb: PrismaClient;
  readonly redis: Redis;
  readonly bull: Redis;
  deps!: Deps;
  app!: FastifyInstance;
  readonly track = { users: new Set<string>(), mobiles: new Set<string>(), files: new Set<string>(), settings: new Set<string>(), flags: new Set<string>(), templates: new Set<string>(), deadLetters: new Set<string>() };
  private seq = 0;
  private ipSeq = 0;
  readonly started = new Date();

  constructor(
    readonly name: string,
    private readonly overrides: HarnessOverrides = {},
  ) {
    this.env = parseApiEnv(process.env);
    this.db = createDb({ databaseUrl: this.env.DATABASE_URL });
    this.jobsDb = new PrismaClient({ datasourceUrl: process.env.JOBS_DATABASE_URL });
    this.redis = new Redis(this.env.REDIS_URL, { maxRetriesPerRequest: 3 });
    this.bull = bullConnection(this.env.REDIS_URL);
  }

  get prefix(): string {
    return `nmhtest:${this.tag}:`;
  }

  readonly logger = () =>
    pino(
      { level: "trace", redact: { paths: LOG_REDACT_PATHS, censor: "[redacted]" }, serializers: LOG_SERIALIZERS },
      new Writable({
        write: (chunk, _enc, cb) => {
          this.logLines.push(String(chunk));
          cb();
        },
      }),
    );

  async start(): Promise<this> {
    const base = defaultConfig(this.env);
    const config: AppConfig = {
      ...base,
      auth: { ...base.auth, ...this.overrides.auth },
      rateLimit: { globalPerMinute: 100_000, loginPerMinute: 100_000, otpPerMinute: 100_000, publicFormPerMinute: 100_000, searchPerMinute: 100_000, ...this.overrides.rateLimit },
      files: { ...base.files, ...this.overrides.files },
      redisPrefix: this.prefix,
      // Tests check real sign-in codes and per-mobile limits; the fixed demo code (development only)
      // would hide both.
      demoOtp: this.overrides.demoOtp ?? null,
    };
    const names = streamNames(config.redisPrefix);
    this.deps = {
      db: this.db,
      redis: this.redis,
      storage: storageFrom(this.env),
      scanner: new EicarTestScanner(),
      cipher: cipherFrom(this.env),
      adapters: this.overrides.adapters === "real" ? adaptersFrom(this.env, { info: () => undefined }) : new AdapterRegistry(this.memory),
      keys: keysFrom(this.env),
      payments: paymentsFrom({ ...this.env, PAYMENT_PROVIDER: "mock" }),
      config,
      jobs: createJobsApi(this.db, this.redis, this.bull, names, { backoffMs: 50 }),
      now: () => new Date(Date.now() + this.clock.offsetMs),
    };
    await syncRbac(this.db);
    await ensureTemplates(this.db);
    await ensureSynonyms(this.db);
    await this.deps.storage.ensureBuckets();
    this.app = await buildApp({
      version: "test",
      loggerInstance: this.logger() as never,
      probes: { database: async () => undefined, redis: async () => undefined },
      deps: this.deps,
    });
    await this.app.ready();
    return this;
  }

  /** Remember a secret; the log check fails if it ever shows up in a log line. */
  secret<T extends string>(value: T): T {
    this.secrets.add(value);
    return value;
  }

  nextIp(): string {
    this.ipSeq++;
    return `10.${randomInt(1, 250)}.${Math.floor(this.ipSeq / 250)}.${(this.ipSeq % 250) + 1}`;
  }

  uniqueMobile(): string {
    const m = `9${String(randomInt(0, 999_999_999)).padStart(9, "0")}`;
    this.track.mobiles.add(m);
    return m;
  }

  async createStaff(roles: RoleKey[], opts: { password?: string; status?: "active" | "disabled"; locale?: "te" | "en" } = {}): Promise<TestUser> {
    const n = ++this.seq;
    const username = `t${this.tag}-${n}`;
    const email = `${username}@test.invalid`;
    const password = this.secret(opts.password ?? `Pw-${randomBytes(9).toString("base64url")}`);
    const roleRows = await this.db.role.findMany({ where: { key: { in: roles } }, select: { id: true } });
    const u = await this.db.user.create({
      data: {
        username,
        email,
        displayName: `Test ${username}`,
        passwordHash: await hashPassword(password),
        status: opts.status ?? "active",
        preferredLocale: opts.locale ?? "en",
        roles: { create: roleRows.map((r) => ({ roleId: r.id })) },
      },
      select: { id: true },
    });
    this.track.users.add(u.id);
    return { id: u.id, username, email, password, roles };
  }

  client(portal: Portal, ip = this.nextIp()): Client {
    return new Client(this, portal, ip);
  }

  async login(user: TestUser, portal: Portal, extra: { totp?: string } = {}): Promise<Client> {
    const c = this.client(portal);
    const r = await c.post("/v1/auth/login", { identifier: user.username, password: user.password, portal, ...extra });
    if (r.statusCode !== 200) throw new Error(`login failed ${r.statusCode}: ${r.body}`);
    return c;
  }

  /** Requests a code, reads it from the in-memory SMS adapter, returns it (registered as a secret). */
  async otpFor(c: Client, mobile: string): Promise<string> {
    const before = this.memory.sms.sent.length;
    const r = await c.post("/v1/auth/otp/request", { mobile });
    if (r.statusCode !== 202) throw new Error(`otp request failed ${r.statusCode}: ${r.body}`);
    const msg = this.memory.sms.sent.slice(before).find((m) => m.to === mobile);
    const code = /(\d{6})/.exec(msg?.body ?? "")?.[1];
    if (!code) throw new Error("no OTP was sent");
    return this.secret(code);
  }

  async auditRows(where: Prisma.AuditLogWhereInput) {
    return this.db.auditLog.findMany({ where: { AND: [where, { createdAt: { gte: this.started } }] }, orderBy: { id: "asc" } });
  }

  /** Fails if any registered secret appears in a captured log line. Also writes the artifacts. */
  checkLogs(): void {
    mkdirSync(artifactsDir, { recursive: true });
    writeFileSync(`${artifactsDir}${this.name}.log`, this.logLines.join(""), "utf8");
    writeFileSync(`${artifactsDir}${this.name}.secrets.json`, JSON.stringify([...this.secrets]), "utf8");
    const all = this.logLines.join("");
    // An all-digit secret (OTP) counts only as a standalone number, not inside a longer digit run
    // such as pino's epoch-ms "time" field, where a 6-digit code would match by chance.
    const appears = (s: string) => (/^\d+$/.test(s) ? new RegExp(`(?<!\\d)${s}(?!\\d)`).test(all) : all.includes(s));
    const leaked = [...this.secrets].filter((s) => s.length >= 6 && appears(s));
    if (leaked.length) throw new Error(`${leaked.length} secret(s) found in the logs of ${this.name}`);
    // Guard against a vacuous pass: request logging must actually have been captured.
    if (!this.logLines.some((l) => l.includes("incoming request"))) throw new Error(`no request logs were captured for ${this.name}`);
  }

  async stop(): Promise<void> {
    await this.app?.close();
    await this.cleanup().catch((e: Error) => console.error(`cleanup failed: ${e.message}`));
    await this.deps?.jobs.close();
    await Promise.allSettled([this.db.$disconnect(), this.jobsDb.$disconnect()]);
    this.redis.disconnect();
    this.bull.disconnect();
  }

  private async cleanup(): Promise<void> {
    const mobiles = [...this.track.mobiles];
    const mobileUsers = await this.db.user.findMany({ where: { mobile: { in: mobiles } }, select: { id: true } });
    const userIds = [...this.track.users, ...mobileUsers.map((u) => u.id)];
    const users = await this.db.user.findMany({ where: { id: { in: userIds } }, select: { email: true } });
    // Files that clinical or financial records point at (lab reports, prescriptions) are evidence: they stay.
    const files = await this.db.fileObject.findMany({
      where: { OR: [{ id: { in: [...this.track.files] } }, { ownerUserId: { in: userIds } }], labReports: { none: {} }, prescriptions: { none: {} }, pharmacyOrders: { none: {} }, labOrderSlips: { none: {} }, applicationDocs: { none: {} }, receipts: { none: {} } },
      select: { id: true, bucket: true, key: true },
    });
    for (const f of files) await this.deps.storage.delete(f.bucket, f.key).catch(() => undefined);
    const aggregates = [...userIds, ...files.map((f) => f.id), ...this.track.settings, ...this.track.flags];
    const db = this.db;
    await db.message.deleteMany({ where: { OR: [{ toAddress: { in: [...mobiles, ...users.map((u) => u.email ?? "")] } }, { toAddress: { contains: this.tag } }] } });
    await db.outboxEvent.deleteMany({ where: { OR: [{ aggregateId: { in: aggregates } }, { aggregateId: { contains: this.tag } }] } });
    await db.deadLetter.deleteMany({ where: { OR: [{ id: { in: [...this.track.deadLetters] } }, { consumer: { contains: this.tag } }] } });
    await db.fileObject.deleteMany({ where: { id: { in: files.map((f) => f.id) } } });
    await db.patientOtp.deleteMany({ where: { mobile: { in: mobiles } } });
    await db.loginAttempt.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { identifier: { contains: this.tag } }, ...mobiles.map((m) => ({ identifier: `mobile:${m.slice(-4)}`, createdAt: { gte: this.started } }))] } });
    await db.authExchangeCode.deleteMany({ where: { userId: { in: userIds } } });
    await db.userRole.deleteMany({ where: { OR: [{ userId: { in: userIds } }, { grantedById: { in: userIds } }] } });
    await db.setting.deleteMany({ where: { key: { in: [...this.track.settings] } } });
    await db.featureFlag.deleteMany({ where: { key: { in: [...this.track.flags] } } });
    await db.notificationTemplate.deleteMany({ where: { key: { in: [...this.track.templates] } } });
    // Redis first: everything under this run's prefix.
    let cursor = "0";
    do {
      const [next, keys] = await this.redis.scan(cursor, "MATCH", `${this.prefix}*`, "COUNT", 500);
      cursor = next;
      if (keys.length) await this.redis.del(...keys);
    } while (cursor !== "0");
    // Users one by one: a user that authored clinical rows (appointments, ...) is kept, because those
    // rows reference it with ON DELETE RESTRICT. That only happens in the test database.
    for (const id of userIds) {
      await db.user.delete({ where: { id } }).catch((e: { code?: string }) => {
        if (e.code !== "P2003" && e.code !== "P2025") throw e;
      });
    }
  }
}

interface Cookie {
  value: string;
  path: string;
}

/** A cookie-jar client for one portal and one client IP. */
export class Client {
  readonly jar = new Map<string, Cookie>();
  constructor(
    private readonly h: Harness,
    readonly portal: Portal,
    readonly ip: string,
  ) {}

  private cookieHeader(url: string): string | undefined {
    const parts = [...this.jar.entries()].filter(([, c]) => url.startsWith(c.path)).map(([k, c]) => `${k}=${c.value}`);
    return parts.length ? parts.join("; ") : undefined;
  }

  async request(method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE", url: string, body?: unknown, headers: Record<string, string> = {}): Promise<LightMyRequestResponse & { json: <T = Record<string, unknown>>() => T }> {
    const cookie = this.cookieHeader(url);
    const res = await this.h.app.inject({
      method,
      url,
      remoteAddress: this.ip,
      headers: { "x-nmh-portal": this.portal, "user-agent": "nmh-test/1.0 (Windows) Chrome/130.0", ...(cookie ? { cookie } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
      payload: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of res.cookies as { name: string; value: string; path?: string; maxAge?: number; expires?: Date }[]) {
      const expired = c.maxAge === 0 || (c.expires && c.expires.getTime() < Date.now()) || c.value === "";
      if (expired) this.jar.delete(c.name);
      else this.jar.set(c.name, { value: c.value, path: c.path ?? "/" });
      if (c.value) this.h.secret(c.value);
    }
    return res as never;
  }

  get = (url: string, headers?: Record<string, string>) => this.request("GET", url, undefined, headers);
  post = (url: string, body: unknown = {}, headers?: Record<string, string>) => this.request("POST", url, body, headers);
  put = (url: string, body: unknown, headers?: Record<string, string>) => this.request("PUT", url, body, headers);
  patch = (url: string, body: unknown, headers?: Record<string, string>) => this.request("PATCH", url, body, headers);
  delete = (url: string, headers?: Record<string, string>) => this.request("DELETE", url, undefined, headers);
}
