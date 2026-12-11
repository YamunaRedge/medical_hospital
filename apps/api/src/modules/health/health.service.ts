import type { DatabaseConnection } from "../../database/connection.ts";

export interface HealthStatus {
  status: "ok" | "ready" | "not_ready";
  service: string;
  version: string;
  uptimeSeconds: number;
  time: string;
  checks?: {
    database: { ok: boolean; latencyMs: number; error?: string };
    redis: { ok: boolean; latencyMs: number; error?: string };
  };
}

export class HealthService {
  constructor(private readonly db: DatabaseConnection, private readonly startTime = Date.now()) {}

  liveness(version: string): HealthStatus {
    return {
      status: "ok",
      service: "nmh-api-express-foundation",
      version,
      uptimeSeconds: Math.max(0, Math.floor((Date.now() - this.startTime) / 1000)),
      time: new Date().toISOString(),
    };
  }

  async readiness(): Promise<HealthStatus> {
    const started = Date.now();
    let database: { ok: boolean; latencyMs: number; error?: string };
    if (!this.db.isConfigured()) {
      database = { ok: false, latencyMs: 0, error: "Database is not configured" };
    } else {
      try {
        await this.db.query("SELECT 1");
        database = { ok: true, latencyMs: Date.now() - started };
      } catch (error) {
        database = { ok: false, latencyMs: Date.now() - started, error: error instanceof Error ? error.name : "Database check failed" };
      }
    }
    const redis = { ok: false, latencyMs: 0, error: "Redis is not part of Express foundation" };
    return {
      status: database.ok ? "ready" : "not_ready",
      service: "nmh-api-express-foundation",
      version: "foundation",
      uptimeSeconds: Math.max(0, Math.floor((Date.now() - this.startTime) / 1000)),
      time: new Date().toISOString(),
      checks: { database, redis },
    };
  }
}
