import { describe, expect, it } from "vitest";
import { databaseConfig, databaseEnvironmentDiagnostics } from "./database.ts";
import { readExpressEnv } from "./env.ts";

describe("database pool configuration", () => {
  it("supports DATABASE_URL when no complete DB_* configuration is present", () => {
    const config = databaseConfig(readExpressEnv({ DATABASE_URL: "postgresql://nmh:nmh@localhost/nmh" }));
    expect(config).toMatchObject({ connectionString: "postgresql://nmh:nmh@localhost/nmh", max: 10, connectionTimeoutMillis: 5000 });
  });

  it("supports individual settings and returns null when unconfigured", () => {
    expect(databaseConfig(readExpressEnv({ DB_HOST: "localhost", DB_PORT: "5432", DB_NAME: "nmh", DB_USER: "nmh_app", DB_PASSWORD: "secret" }))).toMatchObject({
      host: "localhost",
      port: 5432,
      database: "nmh",
      user: "nmh_app",
    });
    expect(databaseConfig(readExpressEnv({}))).toBeNull();
  });

  it("prefers direct PostgreSQL settings over DATABASE_URL", () => {
    expect(databaseConfig(readExpressEnv({
      DATABASE_URL: "postgresql://ignored:ignored@remote/ignored",
      DB_HOST: "localhost",
      DB_PORT: "5432",
      DB_NAME: "nmh_dev",
      DB_USER: "nmh_app",
      DB_PASSWORD: "secret",
    }))).toMatchObject({
      host: "localhost",
      port: 5432,
      database: "nmh_dev",
      user: "nmh_app",
      password: "secret",
    });
  });

  it.each(["DB_HOST", "DB_PORT", "DB_NAME", "DB_USER"] as const)("reports missing configuration when %s is empty", (key) => {
    const source = {
      DB_HOST: "localhost",
      DB_PORT: "5432",
      DB_NAME: "nmh",
      DB_USER: "nmh_app",
      DB_PASSWORD: "test-only",
      [key]: "",
    };
    const env = readExpressEnv(source);
    const diagnostics = databaseEnvironmentDiagnostics(source);

    expect(databaseConfig(env)).toBeNull();
    expect(diagnostics.configurationSource).toBe("missing");
    expect(diagnostics[key === "DB_HOST" ? "dbHostPresent" : key === "DB_PORT" ? "dbPortValid" : key === "DB_NAME" ? "dbNamePresent" : "dbUserPresent"]).toBe(false);
  });

  it("falls back to DATABASE_URL when individual settings are incomplete", () => {
    const env = readExpressEnv({
      DB_HOST: "localhost",
      DB_PORT: "5432",
      DATABASE_URL: "postgresql://nmh_app@remote/nmh",
    });

    expect(databaseConfig(env)).toMatchObject({ connectionString: "postgresql://nmh_app@remote/nmh" });
    expect(databaseEnvironmentDiagnostics(env).configurationSource).toBe("database_url");
  });

  it("reports only safe presence and validity metadata", () => {
    const diagnostics = databaseEnvironmentDiagnostics({
      DB_HOST: "db-host-canary",
      DB_PORT: "5432",
      DB_NAME: "db-name-canary",
      DB_USER: "user-canary",
      DB_PASSWORD: "password-canary",
      DATABASE_URL: "",
      MIGRATION_DATABASE_URL: "migration-url-canary",
    });

    expect(diagnostics).toEqual({
      dbHostPresent: true,
      dbPortValid: true,
      dbNamePresent: true,
      dbUserPresent: true,
      dbPasswordPresent: true,
      databaseUrlPresent: false,
      migrationDatabaseUrlPresent: true,
      configurationSource: "db_fields",
    });
    expect(JSON.stringify(diagnostics)).not.toMatch(/canary/);
  });

  it("reports an invalid port without exposing it", () => {
    const diagnostics = databaseEnvironmentDiagnostics({
      DB_HOST: "localhost",
      DB_PORT: "invalid-port-canary",
      DB_NAME: "nmh",
      DB_USER: "nmh_app",
    });

    expect(diagnostics.dbPortValid).toBe(false);
    expect(diagnostics.configurationSource).toBe("invalid_db_fields");
    expect(JSON.stringify(diagnostics)).not.toContain("invalid-port-canary");
  });
});
