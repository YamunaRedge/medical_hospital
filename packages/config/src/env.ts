/**
 * Environment validation (single source of truth for every env var).
 * Tooling calls `loadEnv()`; the API calls `loadApiEnv()`. Both refuse to start on
 * invalid config. The key set must match .env.example exactly (enforced by env.test.ts).
 */
import { existsSync, readFileSync } from "node:fs";
import { isIP } from "node:net";
import { parseEnv as parseDotenv } from "node:util";
import { z } from "zod";

/** Treat empty strings ("KEY=") as "not set". */
const optionalString = z.preprocess((v) => (v === "" ? undefined : v), z.string().min(1).optional());
const optionalUrl = z.preprocess((v) => (v === "" ? undefined : v), z.string().url().optional());
const bool = z.enum(["true", "false"]).transform((v) => v === "true");
const port = z.coerce.number().int().min(1).max(65535);
const csvUrls = z
  .string()
  .transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean))
  .pipe(z.array(z.string().url()).min(1));

const PLACEHOLDER = /^replace-me/i;

export const envShape = {
  NODE_ENV: z.enum(["development", "test", "production"]),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]),
  TZ: z.literal("UTC", { errorMap: () => ({ message: "TZ must be UTC (times are stored in UTC, shown in Asia/Kolkata)" }) }),

  API_HOST: z.string().min(1),
  API_PORT: port,
  API_PUBLIC_URL: z.string().url(),
  API_DOCS_ENABLED: bool,
  /** Direct pg settings used only by the Express local runtime. */
  DB_HOST: optionalString,
  DB_PORT: z.preprocess((v) => (v === "" || v === undefined ? undefined : v), port.optional()),
  DB_NAME: optionalString,
  DB_USER: optionalString,
  DB_PASSWORD: optionalString,
  JWT_SECRET: optionalString,
  JWT_REFRESH_SECRET: optionalString,
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("30d"),
  STORAGE_TYPE: z.enum(["local"]).default("local"),
  LOCAL_STORAGE_PATH: z.string().default("./uploads"),
  MAX_FILE_SIZE: z.coerce.number().int().positive().default(52428800),
  /**
   * Client IP behind a reverse proxy (rate limits, audit). "false" (default, no proxy), the number
   * of proxy hops in front of the API (e.g. 1), or a comma list of the proxies' IPs/CIDRs.
   * "true" is refused: it would trust a client-supplied X-Forwarded-For.
   */
  TRUST_PROXY: z.preprocess(
    (v) => (v === "" || v === undefined ? "false" : v),
    z
      .string()
      .transform((v, ctx): false | number | string[] => {
        const s = v.trim();
        if (s === "false") return false;
        if (/^\d+$/.test(s)) {
          const hops = Number(s);
          if (hops >= 1 && hops <= 10) return hops;
          ctx.addIssue({ code: "custom", message: "TRUST_PROXY hop count must be 1-10" });
          return z.NEVER;
        }
        const parts = s.split(",").map((x) => x.trim());
        const ok = parts.every((p) => {
          const [addr, bits, extra] = p.split("/");
          const fam = isIP(addr ?? "");
          if (!fam || extra !== undefined) return false;
          return bits === undefined || (/^\d+$/.test(bits) && Number(bits) <= (fam === 4 ? 32 : 128));
        });
        if (!ok) {
          ctx.addIssue({ code: "custom", message: 'TRUST_PROXY must be "false", a hop count (1-10), or proxy IPs/CIDRs (never "true")' });
          return z.NEVER;
        }
        return parts;
      }),
  ),  CORS_ORIGINS: csvUrls,
  /** Production SSO: parent domain shared by every portal (e.g. .narayana.example). Empty in dev: host-only cookies + /v1/auth/exchange. */
  COOKIE_DOMAIN: z.preprocess((v) => (v === "" ? undefined : v), z.string().regex(/^\.?[a-z0-9-]+(\.[a-z0-9-]+)+$/).optional()),

  POSTGRES_USER: z.string().min(1),
  POSTGRES_PASSWORD: z.string().min(1),
  POSTGRES_DB: z.string().min(1),
  POSTGRES_PORT: port,
  APP_DB_PASSWORD: z.string().min(8),
  JOBS_DB_PASSWORD: z.string().min(8),
  REDIS_PORT: port,
  MINIO_PORT: port,
  MINIO_CONSOLE_PORT: port,
  MAILPIT_UI_PORT: port,
  /**
   * How the PowerShell scripts reach Docker: `docker` (Docker Desktop, Linux, CI) or
   * `wsl docker` / `wsl -d <distro> docker` (Docker Engine inside WSL). Scripts only.
   */
  DOCKER_CMD: z.preprocess(
    (v) => (v === "" || v === undefined ? "docker" : v),
    z.string().regex(/^(wsl(\s+-d\s+[\w.-]+)?\s+)?docker$/, 'DOCKER_CMD must be "docker", "wsl docker" or "wsl -d <distro> docker"'),
  ),

  /** Least-privilege application login (nmh_app): DML only, cannot alter the audit log. */
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "DATABASE_URL must be a postgresql:// URL"),
  /** Schema owner, used only by migrations. */
  MIGRATION_DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "MIGRATION_DATABASE_URL must be a postgresql:// URL"),
  /** Workers and maintenance jobs (nmh_jobs, member of nmh_maintenance). */
  JOBS_DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "JOBS_DATABASE_URL must be a postgresql:// URL"),
  REDIS_URL: z.string().regex(/^rediss?:\/\//, "REDIS_URL must be a redis:// or rediss:// URL"),

  S3_ENDPOINT: z.string().url(),
  S3_REGION: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(3),
  S3_SECRET_KEY: z.string().min(8),
  S3_BUCKET_PUBLIC: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/),
  S3_BUCKET_PRIVATE: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/),
  S3_FORCE_PATH_STYLE: bool,

  SMTP_HOST: z.string().min(1),
  SMTP_PORT: port,
  MAIL_FROM: z.string().email(),

  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 characters"),
  FIELD_ENCRYPTION_KEY: z
    .string()
    .refine((v) => !PLACEHOLDER.test(v) && Buffer.from(v, "base64").length === 32 && /^[A-Za-z0-9+/]+={0,2}$/.test(v), {
      message: "FIELD_ENCRYPTION_KEY must be base64 of exactly 32 bytes",
    }),
  FIELD_ENCRYPTION_KEY_ID: z.string().min(1),

  PUBLIC_HOSPITAL_URL: z.string().url(),
  PUBLIC_COLLEGE_URL: z.string().url(),
  // Links from the public sites to the portals (the portals themselves arrive in M7-M8).
  PUBLIC_PATIENT_PORTAL_URL: z.string().url().optional(),
  NEXT_PUBLIC_PATIENT_PORTAL_URL: z.string().url().optional(),
  PUBLIC_REFERRER_PORTAL_URL: z.string().url().optional(),
  // on: every hospital page shows the maintenance page (HTTP 503).
  MAINTENANCE_MODE: z.enum(["on", "off"]).default("off"),

  ENABLE_ONLINE_PHARMACY: bool,

  PAYMENT_PROVIDER: z.enum(["mock", "razorpay"]),
  RAZORPAY_KEY_ID: optionalString,
  RAZORPAY_KEY_SECRET: optionalString,
  RAZORPAY_WEBHOOK_SECRET: optionalString,

  WHATSAPP_PROVIDER: z.enum(["console", "cloud_api"]),
  WHATSAPP_PHONE_NUMBER_ID: optionalString,
  WHATSAPP_ACCESS_TOKEN: optionalString,
  SMS_PROVIDER: z.enum(["console", "http"]),
  SMS_API_URL: optionalUrl,
  SMS_API_KEY: optionalString,
  SMS_SENDER_ID: optionalString,

  SENTRY_DSN: optionalUrl,
  OTEL_EXPORTER_OTLP_ENDPOINT: optionalUrl,
  GA4_MEASUREMENT_ID: optionalString,
  GA4_API_SECRET: optionalString,
} as const;

/**
 * Keys reserved for tooling or the separate Express runtime. The Fastify API
 * must not keep them in process.env or its validated configuration.
 */
export const NON_API_KEYS = [
  "DB_HOST",
  "DB_PORT",
  "DB_NAME",
  "DB_USER",
  "DB_PASSWORD",
  "JWT_SECRET",
  "JWT_REFRESH_SECRET",
  "JWT_ACCESS_EXPIRES_IN",
  "JWT_REFRESH_EXPIRES_IN",
  "STORAGE_TYPE",
  "LOCAL_STORAGE_PATH",
  "MAX_FILE_SIZE",
  "POSTGRES_USER",
  "POSTGRES_PASSWORD",
  "POSTGRES_DB",
  "POSTGRES_PORT",
  "APP_DB_PASSWORD",
  "JOBS_DB_PASSWORD",
  "MIGRATION_DATABASE_URL",
  "JOBS_DATABASE_URL",
  "REDIS_PORT",
  "MINIO_PORT",
  "MINIO_CONSOLE_PORT",
  "MAILPIT_UI_PORT",
  "DOCKER_CMD",
] as const;
type NonApiKey = (typeof NON_API_KEYS)[number];

const apiShape = Object.fromEntries(Object.entries(envShape).filter(([k]) => !(NON_API_KEYS as readonly string[]).includes(k))) as Omit<
  typeof envShape,
  NonApiKey
>;

type Ctx = z.RefinementCtx;
type Partial = Record<string, unknown> & { NODE_ENV: string; SESSION_SECRET: string; PAYMENT_PROVIDER: string };

const userOf = (url: unknown) => {
  try {
    return typeof url === "string" ? decodeURIComponent(new URL(url).username) : "";
  } catch {
    return "";
  }
};

/** Scheme default ports, for URLs that omit the port. */
const DEFAULT_PORTS: Record<string, string> = { "postgres:": "5432", "postgresql:": "5432", "redis:": "6379", "rediss:": "6379", "http:": "80", "https:": "443" };

/** Port (explicit or scheme default) of a URL that points at this machine; undefined for remote hosts. */
const localPortOf = (url: unknown): string | undefined => {
  try {
    if (typeof url !== "string") return undefined;
    const u = new URL(url);
    if (!["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)) return undefined;
    return u.port || DEFAULT_PORTS[u.protocol] || "";
  } catch {
    return undefined;
  }
};

/** Rules shared by the full tooling env and the API env; each rule only inspects keys that exist. */
function refineShared(env: Partial, ctx: Ctx): void {
  const need = (cond: boolean, keys: string[], why: string) => {
    if (!cond) return;
    for (const k of keys) {
      if (!env[k]) ctx.addIssue({ code: "custom", path: [k], message: `${k} is required when ${why}` });
    }
  };
  need(env.PAYMENT_PROVIDER === "razorpay", ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"], "PAYMENT_PROVIDER=razorpay");
  need(env.WHATSAPP_PROVIDER === "cloud_api", ["WHATSAPP_PHONE_NUMBER_ID", "WHATSAPP_ACCESS_TOKEN"], "WHATSAPP_PROVIDER=cloud_api");
  need(env.SMS_PROVIDER === "http", ["SMS_API_URL", "SMS_API_KEY", "SMS_SENDER_ID"], "SMS_PROVIDER=http");
  if (PLACEHOLDER.test(env.SESSION_SECRET)) {
    ctx.addIssue({ code: "custom", path: ["SESSION_SECRET"], message: "SESSION_SECRET is still the placeholder" });
  }
  if ("MIGRATION_DATABASE_URL" in env && userOf(env.DATABASE_URL) && userOf(env.DATABASE_URL) === userOf(env.MIGRATION_DATABASE_URL)) {
    ctx.addIssue({ code: "custom", path: ["DATABASE_URL"], message: "DATABASE_URL must use the least-privilege app role, not the migration owner" });
  }
  // Compose publishes *_PORT; the apps connect through the URLs. For local services they must agree,
  // or the apps silently reach whatever else listens on the URL's port.
  const portPairs: [string, string[]][] = [
    ["POSTGRES_PORT", ["DATABASE_URL", "MIGRATION_DATABASE_URL", "JOBS_DATABASE_URL"]],
    ["REDIS_PORT", ["REDIS_URL"]],
    ["MINIO_PORT", ["S3_ENDPOINT"]],
  ];
  for (const [portKey, urlKeys] of portPairs) {
    if (!(portKey in env)) continue; // API env: compose keys are not present
    for (const urlKey of urlKeys) {
      const local = localPortOf(env[urlKey]);
      if (local !== undefined && local !== String(env[portKey])) {
        ctx.addIssue({ code: "custom", path: [urlKey], message: `${urlKey} uses local port ${local || "(default)"} but ${portKey} is ${String(env[portKey])}` });
      }
    }
  }
  if (env.NODE_ENV !== "production") return;
  if (env.PAYMENT_PROVIDER === "mock") {
    ctx.addIssue({ code: "custom", path: ["PAYMENT_PROVIDER"], message: "mock payment provider is not allowed in production" });
  }
  for (const key of ["POSTGRES_PASSWORD", "APP_DB_PASSWORD", "JOBS_DB_PASSWORD", "S3_SECRET_KEY", "DATABASE_URL", "MIGRATION_DATABASE_URL", "JOBS_DATABASE_URL"]) {
    const value = env[key];
    if (typeof value === "string" && /dev_password/i.test(value)) {
      ctx.addIssue({ code: "custom", path: [key], message: `${key} uses a development default credential` });
    }
  }
  for (const key of ["API_PUBLIC_URL", "PUBLIC_HOSPITAL_URL", "PUBLIC_COLLEGE_URL", "CORS_ORIGINS"]) {
    const value = env[key];
    const urls = Array.isArray(value) ? (value as string[]) : typeof value === "string" ? [value] : [];
    if (urls.some((u) => !u.startsWith("https://"))) {
      ctx.addIssue({ code: "custom", path: [key], message: `${key} must use https:// in production` });
    }
  }
}

/** Full schema: every key in .env.example (tooling, compose, migrations, jobs). */
export const envSchema = z.object(envShape).strip().superRefine((env, ctx) => refineShared(env as unknown as Partial, ctx));
export type Env = z.infer<typeof envSchema>;

/** API schema: everything the API needs and nothing it should not hold. */
export const apiEnvSchema = z.object(apiShape).strip().superRefine((env, ctx) => refineShared(env as unknown as Partial, ctx));
export type ApiEnv = z.infer<typeof apiEnvSchema>;

export class EnvValidationError extends Error {
  constructor(public readonly issues: { path: string; message: string }[]) {
    super(`Invalid environment configuration:\n${issues.map((i) => `  - ${i.path}: ${i.message}`).join("\n")}`);
    this.name = "EnvValidationError";
  }
}

function parseWith<T extends z.ZodTypeAny>(schema: T, source: Record<string, string | undefined>): z.infer<T> {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvValidationError(result.error.issues.map((i) => ({ path: i.path.join(".") || "(root)", message: i.message })));
  }
  return result.data;
}

/** Parse the full env (tooling). Throws EnvValidationError (never prints secret values). */
export function parseEnv(source: Record<string, string | undefined>): Env {
  return parseWith(envSchema, source);
}

/** Parse the API env. Owner/compose keys are ignored if present. */
export function parseApiEnv(source: Record<string, string | undefined>): ApiEnv {
  return parseWith(apiEnvSchema, source);
}

/** Read a dotenv file into a record WITHOUT touching process.env. */
function readEnvFile(envFile?: string): Record<string, string> {
  if (!envFile || !existsSync(envFile)) return {};
  return parseDotenv(readFileSync(envFile, "utf8")) as Record<string, string>;
}

/** Full env for tooling scripts. Real environment variables win over the file. */
export function loadEnv(envFile?: string): Env {
  return parseEnv({ ...readEnvFile(envFile), ...process.env });
}

/**
 * API env: validates only API keys, and removes owner/compose secrets from
 * process.env so no library in the API process can read them.
 */
export function loadApiEnv(envFile?: string): ApiEnv {
  const env = parseApiEnv({ ...readEnvFile(envFile), ...process.env });
  for (const k of NON_API_KEYS) delete process.env[k];
  return env;
}

/** Worker env: the API keys plus the nmh_jobs login (outbox relay, consumers, BullMQ). */
const workerSchema = z
  .object({ ...apiShape, JOBS_DATABASE_URL: envShape.JOBS_DATABASE_URL })
  .strip()
  .superRefine((env, ctx) => refineShared(env as unknown as Partial, ctx));
export type WorkerEnv = z.infer<typeof workerSchema>;

export function parseWorkerEnv(source: Record<string, string | undefined>): WorkerEnv {
  return parseWith(workerSchema, source);
}

export function loadWorkerEnv(envFile?: string): WorkerEnv {
  const env = parseWorkerEnv({ ...readEnvFile(envFile), ...process.env });
  for (const k of NON_API_KEYS) if (k !== "JOBS_DATABASE_URL") delete process.env[k];
  return env;
}

export const ENV_KEYS = Object.keys(envShape).sort();