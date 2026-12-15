import { describe, expect, it } from "vitest";
import { mergeExpressEnvSources, readExpressEnv } from "./env.ts";

describe("Express environment configuration", () => {
  it("uses safe static defaults and leaves database credentials optional", () => {
    const env = readExpressEnv({});
    expect(env.PORT).toBe(4000);
    expect(env.API_HOST).toBe("127.0.0.1");
    expect(env.NODE_ENV).toBe("development");
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.STORAGE_TYPE).toBe("local");
    expect(env.MAX_FILE_SIZE).toBe(52428800);
  });

  it("supports DATABASE_URL and rejects invalid values", () => {
    expect(readExpressEnv({ DATABASE_URL: "postgresql://nmh_app@localhost/nmh" }).DATABASE_URL).toBe("postgresql://nmh_app@localhost/nmh");
    expect(() => readExpressEnv({ PORT: "70000" })).toThrow();
  });

  it.each(["0", "65536", "5432.5", "invalid"])("rejects invalid DB_PORT %s", (DB_PORT) => {
    expect(() => readExpressEnv({ DB_PORT })).toThrow();
  });

  it("normalizes empty database settings to missing values", () => {
    const env = readExpressEnv({
      DATABASE_URL: "   ",
      DB_HOST: " ",
      DB_PORT: "",
      DB_NAME: "",
      DB_USER: "   ",
      DB_PASSWORD: "",
    });

    expect(env).toMatchObject({
      DATABASE_URL: undefined,
      DB_HOST: undefined,
      DB_PORT: undefined,
      DB_NAME: undefined,
      DB_USER: undefined,
      DB_PASSWORD: undefined,
    });
  });

  it("applies process environment values after root .env values", () => {
    const source = mergeExpressEnvSources(
      { DB_HOST: "root-host", DB_PORT: "5432", DB_NAME: "root-db", DB_USER: "root-user" },
      { DB_HOST: "service-host", DB_USER: "nmh_app" },
    );
    const env = readExpressEnv(source);

    expect(env.DB_HOST).toBe("service-host");
    expect(env.DB_PORT).toBe(5432);
    expect(env.DB_NAME).toBe("root-db");
    expect(env.DB_USER).toBe("nmh_app");
  });

  it("uses API_PORT when PORT is not set", () => {
    expect(readExpressEnv({ API_PORT: "4100" }).PORT).toBe(4100);
    expect(readExpressEnv({ API_PORT: "4100", PORT: "4200" }).PORT).toBe(4200);
  });

  it("uses a public listener by default in production and on Render", () => {
    expect(readExpressEnv({ NODE_ENV: "production" }).API_HOST).toBe("0.0.0.0");
    expect(readExpressEnv({ API_HOST: "127.0.0.1", RENDER: "true" }).API_HOST).toBe("0.0.0.0");
  });

  it("does not include migration or administrator credentials in Express config", () => {
    const env = readExpressEnv({
      NMH_DEV_DATABASE_URL: "postgresql://admin:secret@localhost/nmh_dev",
      MIGRATION_DATABASE_URL: "postgresql://owner:secret@localhost/nmh_dev",
      POSTGRES_PASSWORD: "secret",
    });
    expect(Object.keys(env)).not.toContain("NMH_DEV_DATABASE_URL");
    expect(Object.keys(env)).not.toContain("MIGRATION_DATABASE_URL");
    expect(Object.keys(env)).not.toContain("POSTGRES_PASSWORD");
  });
});
