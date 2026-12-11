/** Everything a request handler needs, built once in server.ts (or by the test harness). */
import type { Redis } from "ioredis";
import type { PrismaClient } from "@nmh/db";
import type { AdapterRegistry } from "@nmh/notify";
import type { PermissionKey, Portal, RoleKey } from "@nmh/contracts";
import type { AppConfig } from "./config.ts";
import type { JobsApi } from "./jobs/queues.ts";
import type { Services } from "./services/index.ts";
import type { FieldCipher } from "./lib/crypto.ts";
import type { AntivirusScanner } from "./lib/sniff.ts";
import type { FileStorage } from "./lib/storage.ts";
import type { PaymentProviderApi } from "./lib/payments.ts";

export interface Deps {
  db: PrismaClient;
  redis: Redis;
  storage: FileStorage;
  scanner: AntivirusScanner;
  cipher: FieldCipher;
  /** Channel adapters used for messages sent synchronously (OTP codes, which are never queued). */
  adapters: AdapterRegistry;
  keys: {
    /** Signs access cookies. */
    access: Buffer;
    /** HMAC key for OTP hashes (a 6-digit space must not be brute-forceable offline). */
    otp: Buffer;
    /** Signs short-lived lab-report download links (/v1/files/:id/content?exp&sig). */
    fileUrl: Buffer;
    /** HMAC header for the public sites' revalidate endpoint. */
    revalidate: Buffer;
    /**
     * Shared with the public sites' servers (same derivation from SESSION_SECRET): a GET that carries it
     * (x-nmh-site-token, hex) is a page render, not a visitor, and is not counted against the per-IP limit.
     */
    siteRead: Buffer;
  };
  /** The payment gateway (Mock in dev/demo, Razorpay when configured). */
  payments: PaymentProviderApi;
  config: AppConfig;
  jobs: JobsApi;
  now: () => Date;
}

export interface AuthContext {
  userId: string;
  sessionId: string;
  portal: Portal;
  roles: RoleKey[];
  permissions: Set<PermissionKey>;
  displayName: string;
  patientId: string | null;
  preferredLocale: "te" | "en";
  totpEnabled: boolean;
}

declare module "fastify" {
  interface FastifyInstance {
    deps: Deps;
    svc: Services;
  }
  interface FastifyRequest {
    auth: AuthContext | null;
    /** Why `auth` is null when a cookie was present (expired, revoked, ...). */
    authFailure: "session_expired" | "unauthenticated" | null;
  }
}
