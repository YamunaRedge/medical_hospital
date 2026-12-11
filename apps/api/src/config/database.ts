import type { PoolConfig } from "pg";
import type { ExpressEnv } from "./env.ts";

export function databaseConfig(env: ExpressEnv): PoolConfig | null {
  if (env.DB_HOST && env.DB_PORT && env.DB_NAME && env.DB_USER) {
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
  if (env.DATABASE_URL) {
    return { connectionString: env.DATABASE_URL, max: 10, idleTimeoutMillis: 30000, connectionTimeoutMillis: 5000 };
  }
  return null;
}
