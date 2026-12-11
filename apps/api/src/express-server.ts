import { existsSync, readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import type { Server } from "node:http";
import { fileURLToPath } from "node:url";
import { parseEnv as parseDotEnv } from "node:util";
import { EXPRESS_ENV_KEYS, readExpressEnv } from "./config/env.ts";
import { databaseConfig } from "./config/database.ts";
import { storageConfig } from "./config/storage.ts";
import { PgConnection } from "./database/connection.ts";
import { createExpressApp } from "./express-app.ts";
import { createExpressLogger } from "./utils/logger.ts";

const rootEnv = fileURLToPath(new URL("../../../.env", import.meta.url));
const nonExpressKeys = [
  "MIGRATION_DATABASE_URL",
  "JOBS_DATABASE_URL",
  "NMH_DEV_DATABASE_URL",
  "POSTGRES_USER",
  "POSTGRES_PASSWORD",
  "POSTGRES_DB",
  "POSTGRES_PORT",
  "APP_DB_PASSWORD",
  "JOBS_DB_PASSWORD",
];
const expressEnvKeys = new Set([...EXPRESS_ENV_KEYS, "API_PORT"]);

function readRootExpressEnv(): Record<string, string | undefined> {
  if (!existsSync(rootEnv)) return {};
  const source = readFileSync(rootEnv, "utf8");
  const expressLines = source.split(/\r?\n/).filter((line) => {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    return match !== null && expressEnvKeys.has(match[1]!);
  });
  return parseDotEnv(expressLines.join("\n"));
}

async function main(): Promise<void> {
  const env = readExpressEnv({ ...readRootExpressEnv(), ...process.env });
  for (const key of nonExpressKeys) delete process.env[key];
  const log = createExpressLogger(env.LOG_LEVEL);
  const storage = storageConfig(env);
  await mkdir(storage.root, { recursive: true });
  const db = new PgConnection(databaseConfig(env));
  const app = createExpressApp({ env, db, log });
  const server: Server = app.listen(env.PORT, env.API_HOST, () => {
    log.info({ host: env.API_HOST, port: env.PORT }, "express foundation listening");
  });

  const shutdown = async (signal: string) => {
    log.info({ signal }, "express foundation shutting down");
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.end();
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

void main();
