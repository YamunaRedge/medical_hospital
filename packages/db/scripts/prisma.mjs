// Runs the Prisma CLI as the schema OWNER (MIGRATION_DATABASE_URL).
// The application itself connects as the least-privilege nmh_app role (DATABASE_URL),
// which cannot run DDL. Usage: node scripts/prisma.mjs migrate deploy
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const envFile = fileURLToPath(new URL("../../../.env", import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile); // never overrides variables already set

const owner = process.env.MIGRATION_DATABASE_URL;
if (!owner) {
  console.error("MIGRATION_DATABASE_URL is not set (see .env.example). Run .\\scripts\\setup.ps1 first.");
  process.exit(1);
}

const prismaCli = createRequire(import.meta.url).resolve("prisma/build/index.js");
const result = spawnSync(process.execPath, [prismaCli, ...process.argv.slice(2)], {
  stdio: "inherit",
  cwd: fileURLToPath(new URL("..", import.meta.url)),
  env: { ...process.env, DATABASE_URL: owner },
});
process.exit(result.status ?? 1);
