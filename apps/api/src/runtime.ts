/** Builds the real dependencies from validated env (server.ts, worker.ts, admin scripts). */
import type { Redis } from "ioredis";
import type { ApiEnv } from "@nmh/config/env";
import type { PrismaClient } from "@nmh/db";
import { AdapterRegistry, ConsoleAdapter, DevInboxAdapter, HttpSmsAdapter, SmtpAdapter, WhatsAppCloudAdapter, type ChannelAdapter, type MetaLogger } from "@nmh/notify";
import { defaultConfig, type AppConfig } from "./config.ts";
import type { Deps } from "./deps.ts";
import { createJobsApi, bullConnection, streamNames } from "./jobs/queues.ts";
import { deriveKey, FieldCipher } from "./lib/crypto.ts";
import { EicarTestScanner } from "./lib/sniff.ts";
import { FileStorage } from "./lib/storage.ts";
import { MockProvider, RazorpayProvider, type PaymentProviderApi } from "./lib/payments.ts";

export function storageFrom(env: ApiEnv): FileStorage {
  return new FileStorage({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    accessKeyId: env.S3_ACCESS_KEY,
    secretAccessKey: env.S3_SECRET_KEY,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    buckets: { public: env.S3_BUCKET_PUBLIC, private: env.S3_BUCKET_PRIVATE },
  });
}

/**
 * Channel adapters from env:
 *   email     -> SMTP (Mailpit in dev)
 *   whatsapp  -> Cloud API when WHATSAPP_PROVIDER=cloud_api, else the dev inbox (Mailpit) outside production
 *   sms       -> HTTP gateway when SMS_PROVIDER=http, else the dev inbox outside production
 * In production a "console" provider only logs metadata; nothing is delivered.
 */
export function adaptersFrom(env: ApiEnv, log: MetaLogger): AdapterRegistry {
  const smtp = { host: env.SMTP_HOST, port: env.SMTP_PORT, from: env.MAIL_FROM };
  const dev = env.NODE_ENV !== "production" ? new DevInboxAdapter(smtp, env.NODE_ENV) : null;
  const consoleA = new ConsoleAdapter(log);
  const whatsapp: ChannelAdapter =
    env.WHATSAPP_PROVIDER === "cloud_api"
      ? new WhatsAppCloudAdapter({ phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID!, accessToken: env.WHATSAPP_ACCESS_TOKEN! })
      : (dev ?? consoleA);
  const sms: ChannelAdapter =
    env.SMS_PROVIDER === "http" ? new HttpSmsAdapter({ url: env.SMS_API_URL!, apiKey: env.SMS_API_KEY!, senderId: env.SMS_SENDER_ID! }) : (dev ?? consoleA);
  return new AdapterRegistry({ email: new SmtpAdapter(smtp), whatsapp, sms, push: consoleA });
}

export function cipherFrom(env: ApiEnv): FieldCipher {
  return new FieldCipher(env.FIELD_ENCRYPTION_KEY_ID, { [env.FIELD_ENCRYPTION_KEY_ID]: env.FIELD_ENCRYPTION_KEY });
}

export function keysFrom(env: ApiEnv) {
  return {
    access: deriveKey(env.SESSION_SECRET, "access-token"),
    otp: deriveKey(env.SESSION_SECRET, "otp"),
    fileUrl: deriveKey(env.SESSION_SECRET, "file-url"),
    revalidate: deriveKey(env.SESSION_SECRET, "revalidate"),
    siteRead: deriveKey(env.SESSION_SECRET, "site-read"),
  };
}

/** Mock in dev/demo (its webhook secret is derived from SESSION_SECRET); Razorpay when configured. */
export function paymentsFrom(env: ApiEnv): PaymentProviderApi {
  if (env.PAYMENT_PROVIDER === "razorpay") {
    return new RazorpayProvider({ keyId: env.RAZORPAY_KEY_ID!, keySecret: env.RAZORPAY_KEY_SECRET!, webhookSecret: env.RAZORPAY_WEBHOOK_SECRET! });
  }
  return new MockProvider(deriveKey(env.SESSION_SECRET, "mock-webhook").toString("hex"));
}

export function buildDeps(env: ApiEnv, db: PrismaClient, redis: Redis, log: MetaLogger, overrides: Partial<AppConfig> = {}): Deps & { bull: Redis } {
  const config = { ...defaultConfig(env), ...overrides };
  const bull = bullConnection(env.REDIS_URL);
  return {
    db,
    redis,
    bull,
    storage: storageFrom(env),
    scanner: new EicarTestScanner(),
    cipher: cipherFrom(env),
    adapters: adaptersFrom(env, log),
    keys: keysFrom(env),
    payments: paymentsFrom(env),
    config,
    jobs: createJobsApi(db, redis, bull, streamNames(config.redisPrefix)),
    now: () => new Date(),
  };
}
