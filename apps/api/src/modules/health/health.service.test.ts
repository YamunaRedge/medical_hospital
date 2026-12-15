import type { QueryResult, QueryResultRow } from "pg";
import { describe, expect, it } from "vitest";
import type { DatabaseConnection } from "../../database/connection.ts";
import { HealthService } from "./health.service.ts";

class TestDatabase implements DatabaseConnection {
  readonly queries: string[] = [];

  constructor(
    private readonly configured: boolean,
    private readonly queryError?: Error,
  ) {}

  isConfigured(): boolean {
    return this.configured;
  }

  async query<T extends QueryResultRow = QueryResultRow>(text: string): Promise<QueryResult<T>> {
    this.queries.push(text);
    if (this.queryError) throw this.queryError;
    return { command: "SELECT", rowCount: 1, oid: 0, fields: [], rows: [] };
  }

  async end(): Promise<void> {}
}

describe("HealthService database readiness", () => {
  it("reports configuration missing without attempting a query", async () => {
    const db = new TestDatabase(false);
    const status = await new HealthService(db).readiness();

    expect(status.status).toBe("not_ready");
    expect(status.checks?.database).toMatchObject({ ok: false, error: "Database is not configured" });
    expect(db.queries).toEqual([]);
  });

  it("reports a safe database error when the configured pool cannot connect", async () => {
    const db = new TestDatabase(true, Object.assign(new Error("secret-canary"), { code: "ECONNREFUSED" }));
    const status = await new HealthService(db).readiness();

    expect(status.status).toBe("not_ready");
    expect(status.checks?.database).toMatchObject({ ok: false, error: "ECONNREFUSED" });
    expect(db.queries).toEqual(["SELECT 1"]);
    expect(JSON.stringify(status)).not.toContain("secret-canary");
  });

  it("reports ready only after the database query succeeds", async () => {
    const db = new TestDatabase(true);
    const status = await new HealthService(db).readiness();

    expect(status.status).toBe("ready");
    expect(status.checks?.database.ok).toBe(true);
    expect(db.queries).toEqual(["SELECT 1"]);
  });
});
