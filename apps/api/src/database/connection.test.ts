import { describe, expect, it } from "vitest";
import { PgConnection, safeDatabaseErrorCode } from "./connection.ts";

describe("PostgreSQL connection pool", () => {
  it("creates a lazy pool from valid configuration", async () => {
    const db = new PgConnection({
      host: "127.0.0.1",
      port: 5432,
      database: "nmh_test",
      user: "nmh_app",
    });

    expect(db.isConfigured()).toBe(true);
    expect(db.getPool()?.totalCount).toBe(0);
    await db.end();
  });

  it("does not create a pool without configuration", async () => {
    const db = new PgConnection(null);

    expect(db.isConfigured()).toBe(false);
    expect(db.getPool()).toBeNull();
    await db.end();
  });
});

describe("safe PostgreSQL error codes", () => {
  it("returns an error code without returning its message", () => {
    const error = Object.assign(new Error("password-canary at private-host-canary"), { code: "28P01" });

    expect(safeDatabaseErrorCode(error)).toBe("28P01");
    expect(safeDatabaseErrorCode(error)).not.toContain("canary");
  });

  it("uses a safe error name when no code is available", () => {
    expect(safeDatabaseErrorCode(new Error("private-host-canary"))).toBe("Error");
    expect(safeDatabaseErrorCode("private-host-canary")).toBe("DATABASE_ERROR");
  });
});
