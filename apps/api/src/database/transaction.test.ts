import { describe, expect, it, vi } from "vitest";
import type { Pool, PoolClient } from "pg";
import { withSavepoint, withTransaction } from "./transaction.ts";

describe("database transaction utilities", () => {
  it("commits and releases the client", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const release = vi.fn();
    const pool = { connect: vi.fn().mockResolvedValue({ query, release }) } as unknown as Pool;
    const result = await withTransaction(pool, async () => "ok");
    expect(result).toBe("ok");
    expect(query.mock.calls.map((call) => call[0])).toEqual(["BEGIN", "COMMIT"]);
    expect(release).toHaveBeenCalledOnce();
  });

  it("rolls back and releases the client", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const release = vi.fn();
    const pool = { connect: vi.fn().mockResolvedValue({ query, release }) } as unknown as Pool;
    await expect(withTransaction(pool, async () => { throw new Error("failure"); })).rejects.toThrow("failure");
    expect(query.mock.calls.map((call) => call[0])).toEqual(["BEGIN", "ROLLBACK"]);
    expect(release).toHaveBeenCalledOnce();
  });

  it("uses savepoints and rolls back nested work", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const client = { query } as unknown as PoolClient;
    await expect(withSavepoint(client, "nested", async () => { throw new Error("nested failure"); })).rejects.toThrow("nested failure");
    expect(query.mock.calls.map((call) => call[0])).toEqual(["SAVEPOINT nested", "ROLLBACK TO SAVEPOINT nested", "RELEASE SAVEPOINT nested"]);
  });

  it("nests transactions through savepoints instead of committing an outer transaction", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const release = vi.fn();
    const pool = { connect: vi.fn().mockResolvedValue({ query, release }) } as unknown as Pool;
    await withTransaction(pool, async (outer) => {
      await outer.query("SELECT outer_work");
      await withTransaction(pool, async (nested) => {
        await nested.query("SELECT nested_work");
      });
    });
    const statements = query.mock.calls.map((call) => call[0]);
    expect(statements[0]).toBe("BEGIN");
    expect(statements.some((statement) => String(statement).startsWith("SAVEPOINT nmh_nested_"))).toBe(true);
    expect(statements[statements.length - 1]).toBe("COMMIT");
    expect(release).toHaveBeenCalledOnce();
  });

  it("serializes concurrent nested savepoints on the same transaction", async () => {
    const query = vi.fn().mockResolvedValue({ rows: [] });
    const release = vi.fn();
    const pool = { connect: vi.fn().mockResolvedValue({ query, release }) } as unknown as Pool;
    await withTransaction(pool, async () => {
      await Promise.all([
        withTransaction(pool, async () => undefined),
        withTransaction(pool, async () => undefined),
      ]);
    });
    const savepoints = query.mock.calls.map((call) => call[0]).filter((statement) => String(statement).startsWith("SAVEPOINT nmh_nested_"));
    const releases = query.mock.calls.map((call) => call[0]).filter((statement) => String(statement).startsWith("RELEASE SAVEPOINT nmh_nested_"));
    expect(savepoints).toHaveLength(2);
    expect(releases).toHaveLength(2);
  });
});
