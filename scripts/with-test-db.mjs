// Runs a command against the integration-test database (<db>_test, e.g. nmh_test), never the
// dev database. Clinical rows created through the API are real (mock=false) and cannot be
// deleted by design (hard-delete guard), so tests must not write them into the dev database.
//
//   node scripts/with-test-db.mjs <command> [args...]
//
// 1. loads .env, rewrites DATABASE_URL / MIGRATION_DATABASE_URL / JOBS_DATABASE_URL to <db>_test
// 2. creates <db>_test if missing (as the schema owner) and grants CONNECT to the app logins
// 3. applies all migrations to it (prisma migrate deploy)
// 4. runs the command with the rewritten env
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const envFile = `${root}.env`;
if (existsSync(envFile)) process.loadEnvFile(envFile);
if (process.env.NODE_ENV === "production") {
  console.error("with-test-db: refusing to run with NODE_ENV=production");
  process.exit(1);
}

const toTest = (url) => {
  if (!url) return url;
  const u = new URL(url);
  const db = u.pathname.replace(/^\//, "");
  if (!db) throw new Error("database URL has no database name");
  u.pathname = `/${db.endsWith("_test") ? db : `${db}_test`}`;
  return u.toString();
};

const owner = process.env.MIGRATION_DATABASE_URL;
if (!owner) {
  console.error("with-test-db: MIGRATION_DATABASE_URL is not set");
  process.exit(1);
}
const env = { ...process.env, DATABASE_URL: toTest(process.env.DATABASE_URL), MIGRATION_DATABASE_URL: toTest(owner), JOBS_DATABASE_URL: toTest(process.env.JOBS_DATABASE_URL) };
const testDb = new URL(env.MIGRATION_DATABASE_URL).pathname.slice(1);
if (!/^[a-z0-9_]+_test$/.test(testDb)) {
  console.error(`with-test-db: unexpected test database name ${testDb}`);
  process.exit(1);
}

// Create the database and grant the app logins, through the Prisma client of @nmh/db (connected to the owner's own database).
const requireDb = createRequire(`${root}packages/db/package.json`);
const { PrismaClient } = requireDb("@prisma/client");
const admin = new PrismaClient({ datasourceUrl: owner });
try {
  const exists = await admin.$queryRawUnsafe(`SELECT 1 FROM pg_database WHERE datname = '${testDb}'`);
  if (exists.length === 0) {
    await admin.$executeRawUnsafe(`CREATE DATABASE "${testDb}"`);
    console.log(`with-test-db: created database ${testDb}`);
  }
  for (const login of ["nmh_app", "nmh_jobs"]) {
    await admin.$executeRawUnsafe(`GRANT CONNECT ON DATABASE "${testDb}" TO ${login}`).catch(() => undefined);
  }
} finally {
  await admin.$disconnect();
}

const prismaCli = requireDb.resolve("prisma/build/index.js");
const migrate = spawnSync(process.execPath, [prismaCli, "migrate", "deploy"], { cwd: `${root}packages/db`, env: { ...env, DATABASE_URL: env.MIGRATION_DATABASE_URL }, stdio: ["ignore", "pipe", "inherit"] });
if (migrate.status !== 0) {
  console.error(String(migrate.stdout ?? ""));
  process.exit(migrate.status ?? 1);
}
const applied = String(migrate.stdout ?? "").match(/Applying migration/g)?.length ?? 0;
console.log(`with-test-db: ${testDb} is migrated${applied ? ` (${applied} applied now)` : ""}`);

const [cmd, ...args] = process.argv.slice(2);
if (!cmd) process.exit(0);
const r = spawnSync(cmd, args, { stdio: "inherit", env, shell: process.platform === "win32" });
process.exit(r.status ?? 1);
