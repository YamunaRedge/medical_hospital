import type { PoolConfig } from "pg";
import type { ExpressEnv } from "./env.ts";

interface DatabaseEnvironmentInput {
  DATABASE_URL?: unknown;
  DB_HOST?: unknown;
  DB_PORT?: unknown;
  DB_NAME?: unknown;
  DB_USER?: unknown;
  DB_PASSWORD?: unknown;
  MIGRATION_DATABASE_URL?: unknown;
}

export interface DatabaseEnvironmentDiagnostics {
  dbHostPresent: boolean;
  dbPortValid: boolean;
  dbNamePresent: boolean;
  dbUserPresent: boolean;
  dbPasswordPresent: boolean;
  databaseUrlPresent: boolean;
  migrationDatabaseUrlPresent: boolean;
  configurationSource: "db_fields" | "database_url" | "missing" | "invalid_db_fields";
}

function isPresent(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidPort(value: unknown): boolean {
  if (typeof value !== "string" && typeof value !== "number") return false;
  if (typeof value === "string" && value.trim() === "") return false;
  const port = Number(value);
  return Number.isInteger(port) && port >= 1 && port <= 65535;
}

export function databaseEnvironmentDiagnostics(env: DatabaseEnvironmentInput): DatabaseEnvironmentDiagnostics {
  const dbHostPresent = isPresent(env.DB_HOST);
  const dbPortValid = isValidPort(env.DB_PORT);
  const dbNamePresent = isPresent(env.DB_NAME);
  const dbUserPresent = isPresent(env.DB_USER);
  const dbPasswordPresent = isPresent(env.DB_PASSWORD);
  const databaseUrlPresent = isPresent(env.DATABASE_URL);
  const migrationDatabaseUrlPresent = isPresent(env.MIGRATION_DATABASE_URL);
  const directConfigComplete = dbHostPresent && dbPortValid && dbNamePresent && dbUserPresent;
  const invalidDirectPort = isPresent(env.DB_PORT) && !dbPortValid;

  return {
    dbHostPresent,
    dbPortValid,
    dbNamePresent,
    dbUserPresent,
    dbPasswordPresent,
    databaseUrlPresent,
    migrationDatabaseUrlPresent,
    configurationSource: invalidDirectPort
      ? "invalid_db_fields"
      : directConfigComplete
        ? "db_fields"
        : databaseUrlPresent
          ? "database_url"
          : "missing",
  };
}

export function databaseConfig(env: ExpressEnv): PoolConfig | null {
  const diagnostics = databaseEnvironmentDiagnostics(env);
  if (diagnostics.configurationSource === "db_fields") {
    return {
      host: env.DB_HOST,
      port: env.DB_PORT,
      database: env.DB_NAME,
      user: env.DB_USER,
      ...(env.DB_PASSWORD ? { password: env.DB_PASSWORD } : {}),
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };
  }
  if (diagnostics.configurationSource === "database_url") {
    return { connectionString: env.DATABASE_URL, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 };
  }
  return null;
}
