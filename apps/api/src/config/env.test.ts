import { describe, expect, it } from "vitest";
import { readExpressEnv } from "./env.ts";

describe("Express environment configuration", () => {
  it("uses safe static defaults and leaves database credentials optional", () => {
    const env = readExpressEnv({});
    expect(env.PORT).toBe(4000);
    expect(env.NODE_ENV).toBe("development");
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.STORAGE_TYPE).toBe("local");
    expect(env.MAX_FILE_SIZE).toBe(52428800);
  });

  it("supports DATABASE_URL and rejects invalid values", () => {
    expect(readExpressEnv({ DATABASE_URL: "postgresql://nmh_app@localhost/nmh" }).DATABASE_URL).toBe("postgresql://nmh_app@localhost/nmh");
    expect(() => readExpressEnv({ PORT: "70000" })).toThrow();
  });

  it("uses API_PORT when PORT is not set", () => {
    expect(readExpressEnv({ API_PORT: "4100" }).PORT).toBe(4100);
    expect(readExpressEnv({ API_PORT: "4100", PORT: "4200" }).PORT).toBe(4200);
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
