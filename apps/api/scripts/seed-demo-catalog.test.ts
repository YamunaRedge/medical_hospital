import { describe, expect, it } from "vitest";
import { assertDatabaseIdentity, resolveMode, validateSeedTarget } from "./seed-demo-catalog.ts";

const hostedUrl = "postgresql://nmh_catalog_seed:example@dpg-example.oregon-postgres.render.com:5432/nmh_dev_3uqm?sslmode=require";

describe("demo catalog seed safety", () => {
  it("defaults to a transactional dry run", () => {
    expect(resolveMode([])).toBe("seed-dry-run");
    expect(resolveMode(["--dry-run"])).toBe("seed-dry-run");
    expect(resolveMode(["--rollback"])).toBe("rollback-dry-run");
  });

  it("requires explicit confirmation to commit or roll back", () => {
    expect(resolveMode(["--execute"])).toBe("seed-commit");
    expect(resolveMode(["--rollback", "--confirm-rollback"])).toBe("rollback-commit");
    expect(() => resolveMode(["--rollback", "--execute"])).toThrow();
    expect(() => resolveMode(["--dry-run", "--execute"])).toThrow();
    expect(() => resolveMode(["--confirm-rollback"])).toThrow();
  });

  it("requires the dedicated hosted target URL and rejects local or reused URLs", () => {
    const env = {
      NMH_CATALOG_TARGET: "render-free-demo",
      NMH_CATALOG_SEED_DATABASE_URL: hostedUrl,
    };
    expect(validateSeedTarget(env)).toBe(hostedUrl);
    expect(() => validateSeedTarget({ ...env, NMH_CATALOG_TARGET: "local" })).toThrow();
    expect(() => validateSeedTarget({ ...env, NMH_CATALOG_SEED_DATABASE_URL: "postgresql://nmh_catalog_seed:example@localhost/nmh_dev_3uqm?sslmode=require" })).toThrow(/Local database hosts/);
    expect(() => validateSeedTarget({ ...env, NMH_CATALOG_SEED_DATABASE_URL: hostedUrl.replace("dpg-example.oregon-postgres.render.com", "db.example.invalid") })).toThrow(/Render PostgreSQL host/);
    expect(() => validateSeedTarget({ ...env, NMH_CATALOG_SEED_DATABASE_URL: hostedUrl.replace("/nmh_dev_3uqm?", "/other_db?") })).toThrow(/must address database/);
    expect(() => validateSeedTarget({ ...env, DATABASE_URL: hostedUrl })).toThrow(/separately configured credential/);
    expect(() => validateSeedTarget({ ...env, NMH_CATALOG_SEED_DATABASE_URL: hostedUrl.replace("?sslmode=require", "") })).toThrow(/TLS/);
  });

  it("uses a separate rollback URL and maintenance role path", () => {
    const rollbackUrl = "postgresql://nmh_jobs:example@dpg-example.oregon-postgres.render.com:5432/nmh_dev_3uqm?sslmode=require";
    expect(validateSeedTarget({
      NMH_CATALOG_TARGET: "render-free-demo",
      NMH_CATALOG_ROLLBACK_DATABASE_URL: rollbackUrl,
    }, true)).toBe(rollbackUrl);
    expect(() => validateSeedTarget({
      NMH_CATALOG_TARGET: "render-free-demo",
      JOBS_DATABASE_URL: rollbackUrl,
      NMH_CATALOG_ROLLBACK_DATABASE_URL: rollbackUrl,
    }, true)).toThrow(/separately configured credential/);
  });

  it("validates the database name and role without exposing credentials", () => {
    expect(() => assertDatabaseIdentity({ database: "another_db", currentUser: "nmh_catalog_seed" })).toThrow(/expected nmh_dev_3uqm/);
    expect(() => assertDatabaseIdentity({ database: "nmh_dev_3uqm", currentUser: "nmh_app" })).toThrow(/expected nmh_catalog_seed/);
    expect(() => assertDatabaseIdentity({ database: "nmh_dev_3uqm", currentUser: "nmh_jobs" }, true)).not.toThrow();
  });
});
