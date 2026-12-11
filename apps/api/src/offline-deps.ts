/**
 * Dependencies that never connect anywhere. They let the full route tree be built for OpenAPI
 * generation and route/spec tests without Postgres, Redis or MinIO. Any real call fails.
 */
import { Redis } from "ioredis";
import { createDb } from "@nmh/db";
import { AdapterRegistry } from "@nmh/notify";
import { defaultConfig } from "./config.ts";
import type { Deps } from "./deps.ts";
import { deriveKey, FieldCipher } from "./lib/crypto.ts";
import { EicarTestScanner } from "./lib/sniff.ts";
import { FileStorage } from "./lib/storage.ts";
import { MockProvider } from "./lib/payments.ts";

export function offlineDeps(): Deps {
  const offline = () => Promise.reject(new Error("offline dependencies: no services during generation"));
  return {
    db: createDb({ databaseUrl: "postgresql://offline:offline@127.0.0.1:1/offline" }),
    redis: new Redis({ lazyConnect: true, enableOfflineQueue: false, maxRetriesPerRequest: 0 }),
    storage: new FileStorage({ endpoint: "http://127.0.0.1:1", region: "x", accessKeyId: "x", secretAccessKey: "x", forcePathStyle: true, buckets: { public: "p", private: "q" } }),
    scanner: new EicarTestScanner(),
    cipher: new FieldCipher("offline", { offline: Buffer.alloc(32).toString("base64") }),
    adapters: new AdapterRegistry({}),
    keys: { access: deriveKey("offline".repeat(6), "access"), otp: deriveKey("offline".repeat(6), "otp"), fileUrl: deriveKey("offline".repeat(6), "file-url"), revalidate: deriveKey("offline".repeat(6), "revalidate"), siteRead: deriveKey("offline".repeat(6), "site-read") },
    payments: new MockProvider("offline"),
    config: defaultConfig({ NODE_ENV: "test", API_PUBLIC_URL: "http://localhost:4000", CORS_ORIGINS: ["http://localhost:3000"] }),
    jobs: { enqueueMessage: offline, status: offline, retryDeadLetter: offline, close: async () => undefined },
    now: () => new Date(),
  };
}
