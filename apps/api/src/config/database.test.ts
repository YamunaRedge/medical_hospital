import { describe, expect, it } from "vitest";
import { databaseConfig } from "./database.ts";
import { readExpressEnv } from "./env.ts";

describe("database pool configuration", () => {
  it("uses DATABASE_URL first", () => {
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
});
