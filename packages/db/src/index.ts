import { PrismaClient } from "@prisma/client";

export * from "@prisma/client";

export type DbLogLevel = "warn" | "error";
export type DbLogSink = (level: DbLogLevel, entry: { target: string; message: string }) => void;

export interface CreateDbOptions {
  databaseUrl: string;
  /** Receives sanitised Prisma warnings/errors. Prisma never writes to stdout directly. */
  onLog?: DbLogSink;
}

/**
 * Prisma messages can contain the failing invocation (argument values: names,
 * mobiles) and host:port details. Keep only the first line and strip anything
 * that looks like an address, a quoted value or an argument dump.
 */
export function sanitizePrismaMessage(message: string): string {
  return (
    message
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .filter((l) => !/invocation/i.test(l))[0] ?? "prisma error"
  )
    .replace(/postgres(?:ql)?:\/\/\S+/gi, "[url]")
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, "[host]")
    .replace(/\blocalhost(?::\d+)?\b/gi, "[host]")
    .replace(/`[^`]*`/g, "[value]")
    .replace(/"[^"]*"/g, "[value]")
    .replace(/'[^']*'/g, "[value]")
    .slice(0, 200);
}

export function createDb({ databaseUrl, onLog }: CreateDbOptions): PrismaClient {
  const db = new PrismaClient({
    datasourceUrl: databaseUrl,
    errorFormat: "minimal",
    // A busy laptop (demo) can pause a short transaction for seconds; 5 s (the default) failed requests.
    transactionOptions: { maxWait: 10_000, timeout: 20_000 },
    log: [
      { emit: "event", level: "warn" },
      { emit: "event", level: "error" },
    ],
  });
  const sink: DbLogSink = onLog ?? (() => undefined);
  db.$on("warn", (e) => sink("warn", { target: e.target, message: sanitizePrismaMessage(e.message) }));
  db.$on("error", (e) => sink("error", { target: e.target, message: sanitizePrismaMessage(e.message) }));
  return db;
}

export interface PrivilegeFacts {
  role: string;
  isSuperuser: boolean;
  ownsAuditLog: boolean;
  hasMaintenance: boolean;
}

/** The API must run as the least-privilege app login: never superuser, owner or maintenance. */
export function evaluatePrivileges(f: PrivilegeFacts): { ok: true } | { ok: false; reason: string } {
  if (f.isSuperuser) return { ok: false, reason: `database role "${f.role}" is a superuser` };
  if (f.ownsAuditLog) return { ok: false, reason: `database role "${f.role}" owns the schema (use the nmh_app login, not the migration owner)` };
  if (f.hasMaintenance) return { ok: false, reason: `database role "${f.role}" holds or can SET ROLE to nmh_maintenance (the API must use the nmh_app login)` };
  return { ok: true };
}

export async function readPrivilegeFacts(db: PrismaClient): Promise<PrivilegeFacts> {
  const [row] = await db.$queryRaw<{ role: string; is_superuser: boolean; owns_audit: boolean; has_maint: boolean }[]>`
    SELECT current_user::text AS role,
           r.rolsuper AS is_superuser,
           -- MEMBER, not name equality: a member of the owner role can act as the owner.
           COALESCE((SELECT pg_has_role(current_user, tableowner, 'MEMBER') FROM pg_tables WHERE schemaname = 'public' AND tablename = 'AuditLog'), false) AS owns_audit,
           -- USAGE covers inherited powers; SET covers a login that can switch to it (nmh_jobs: INHERIT FALSE, SET TRUE).
           (EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nmh_maintenance')
              AND (pg_has_role(current_user, 'nmh_maintenance', 'USAGE') OR pg_has_role(current_user, 'nmh_maintenance', 'SET'))) AS has_maint
    FROM pg_roles r WHERE r.rolname = current_user`;
  if (!row) throw new Error("could not read role facts");
  return { role: row.role, isSuperuser: row.is_superuser, ownsAuditLog: row.owns_audit, hasMaintenance: row.has_maint };
}

/** Cheap liveness probe used by /readyz. */
export async function pingDb(db: PrismaClient): Promise<void> {
  await db.$queryRawUnsafe("SELECT 1");
}
