import { existsSync, readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import type { Server } from "node:http";
import { fileURLToPath } from "node:url";
import { parseEnv as parseDotEnv } from "node:util";
import { EXPRESS_ENV_KEYS, mergeExpressEnvSources, readExpressEnv } from "./config/env.ts";
import { databaseConfig, databaseEnvironmentDiagnostics } from "./config/database.ts";
import { storageConfig } from "./config/storage.ts";
import { PgConnection, safeDatabaseErrorCode } from "./database/connection.ts";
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

async function checkDatabaseConnection(db: PgConnection, log: ReturnType<typeof createExpressLogger>): Promise<void> {
  if (!db.isConfigured()) {
    log.warn({ databaseStatus: "configuration_missing" }, "PostgreSQL startup probe skipped");
    return;
  }

  try {
    await db.query("SELECT 1");
    log.info({ databaseStatus: "connected" }, "PostgreSQL startup probe succeeded");
  } catch (error) {
    log.error(
      { databaseStatus: "connection_failed", errorCode: safeDatabaseErrorCode(error) },
      "PostgreSQL startup probe failed",
    );
  }
}

async function main(): Promise<void> {
  const envSource = mergeExpressEnvSources(readRootExpressEnv(), process.env);
  const environmentDiagnostics = databaseEnvironmentDiagnostics(envSource);
  let env: ReturnType<typeof readExpressEnv>;
  try {
    env = readExpressEnv(envSource);
  } catch (error) {
    const startupLog = createExpressLogger("info");
    startupLog.error(
      {
        database: {
          ...environmentDiagnostics,
          poolInitialized: false,
          connectionStatus: "configuration_invalid",
        },
        errorCode: safeDatabaseErrorCode(error),
      },
      "Express environment validation failed",
    );
    throw error;
  }

  for (const key of nonExpressKeys) delete process.env[key];
  const log = createExpressLogger(env.LOG_LEVEL);
  log.info({ database: environmentDiagnostics }, "PostgreSQL environment inspected");
  const storage = storageConfig(env);
  await mkdir(storage.root, { recursive: true });
  const poolConfig = databaseConfig(env);
  let db: PgConnection;
  try {
    db = new PgConnection(poolConfig);
  } catch (error) {
    log.error(
      {
        database: {
          ...environmentDiagnostics,
          poolInitialized: false,
          connectionStatus: "pool_initialization_failed",
        },
        errorCode: safeDatabaseErrorCode(error),
      },
      "PostgreSQL pool initialization failed",
    );
    throw error;
  }
  log.info(
    {
      database: {
        ...environmentDiagnostics,
        poolInitialized: db.isConfigured(),
        connectionStatus: db.isConfigured() ? "not_checked" : "configuration_missing",
      },
    },
    "PostgreSQL pool initialization evaluated",
  );
  const app = createExpressApp({ env, db, log });
  const server: Server = app.listen(env.PORT, env.API_HOST, () => {
    log.info({ host: env.API_HOST, port: env.PORT }, "express foundation listening");
  });
  void checkDatabaseConnection(db, log);

  const shutdown = async (signal: string) => {
    log.info({ signal }, "express foundation shutting down");
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.end();
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

void main();
