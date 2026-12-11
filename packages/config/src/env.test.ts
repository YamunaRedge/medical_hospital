import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { ENV_KEYS, EnvValidationError, loadApiEnv, NON_API_KEYS, parseApiEnv, parseEnv } from "./env.ts";

const examplePath = fileURLToPath(new URL("../../../.env.example", import.meta.url));

function parseDotenv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    out[line.slice(0, eq)] = line.slice(eq + 1);
  }
  return out;
}

const example = parseDotenv(readFileSync(examplePath, "utf8"));
/** .env.example with the two generated secrets filled in, as setup.ps1 does. */
const valid = (): Record<string, string> => ({
  ...example,
  SESSION_SECRET: randomBytes(32).toString("hex"),
  FIELD_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
});

describe(".env.example", () => {
  it("declares exactly the keys the env schema validates (no missing, no extra)", () => {
    expect(Object.keys(example).sort()).toEqual(ENV_KEYS);
  });

  it("contains no real secrets: secret fields are placeholders or dev defaults", () => {
    expect(example.SESSION_SECRET).toMatch(/^replace-me/);
    expect(example.FIELD_ENCRYPTION_KEY).toMatch(/^replace-me/);
    for (const k of ["RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET", "WHATSAPP_ACCESS_TOKEN", "SMS_API_KEY", "GA4_API_SECRET", "SENTRY_DSN"]) {
      expect(example[k], k).toBe("");
    }
  });

  it("is rejected as-is until setup generates the secrets", () => {
    expect(() => parseEnv(example)).toThrow(EnvValidationError);
  });
});

describe("local service ports", () => {
  it("rejects a *_PORT that disagrees with the local URL using it", () => {
    const e = { ...valid(), POSTGRES_PORT: "5433" };
    expect(() => parseEnv(e)).toThrow(/DATABASE_URL uses local port 5432 but POSTGRES_PORT is 5433/);
    expect(() => parseEnv({ ...valid(), REDIS_PORT: "6380" })).toThrow(/REDIS_URL/);
    expect(() => parseEnv({ ...valid(), MINIO_PORT: "9100" })).toThrow(/S3_ENDPOINT/);
  });

  it("accepts a moved port when every URL moved with it, and ignores remote hosts", () => {
    const moved: Record<string, string> = { ...valid(), POSTGRES_PORT: "5433" };
    for (const k of ["DATABASE_URL", "MIGRATION_DATABASE_URL", "JOBS_DATABASE_URL"] as const) moved[k] = moved[k]!.replace(":5432/", ":5433/");
    expect(parseEnv(moved).POSTGRES_PORT).toBe(5433);
    expect(parseEnv({ ...valid(), REDIS_URL: "redis://cache.internal:6400/0" }).REDIS_PORT).toBe(6379);
    // no explicit port = the scheme default (5432 / 6379), which matches the default *_PORT values
    expect(parseEnv({ ...valid(), REDIS_URL: "redis://localhost/0" }).REDIS_PORT).toBe(6379);
    expect(() => parseEnv({ ...valid(), REDIS_URL: "redis://localhost/0", REDIS_PORT: "6380" })).toThrow(/REDIS_URL uses local port 6379/);
  });
});

describe("TRUST_PROXY", () => {
  it("is false by default; accepts a hop count or proxy addresses; refuses true", () => {
    const e = valid();
    delete e.TRUST_PROXY;
    expect(parseEnv(e).TRUST_PROXY).toBe(false);
    expect(parseEnv({ ...valid(), TRUST_PROXY: "1" }).TRUST_PROXY).toBe(1);
    expect(parseEnv({ ...valid(), TRUST_PROXY: "10.0.0.0/8, 127.0.0.1" }).TRUST_PROXY).toEqual(["10.0.0.0/8", "127.0.0.1"]);
    for (const bad of ["true", "abc", "1,2", "0", "loopback", "10.0.0.0/33", "999.1.1.1"]) expect(() => parseEnv({ ...valid(), TRUST_PROXY: bad }), bad).toThrow(EnvValidationError);
    expect(parseEnv({ ...valid(), TRUST_PROXY: "::1, fd00::/8" }).TRUST_PROXY).toEqual(["::1", "fd00::/8"]);
  });
});

describe("DOCKER_CMD", () => {
  it("defaults to docker and accepts the WSL forms", () => {
    const e = valid();
    delete e.DOCKER_CMD;
    expect(parseEnv(e).DOCKER_CMD).toBe("docker");
    for (const v of ["docker", "wsl docker", "wsl -d Ubuntu docker", "wsl -d Ubuntu-24.04 docker"]) {
      expect(parseEnv({ ...valid(), DOCKER_CMD: v }).DOCKER_CMD, v).toBe(v);
    }
  });

  it("rejects anything that could inject extra shell commands", () => {
    for (const v of ["docker & del x", "wsl docker; rm -rf /", "podman", "wsl sudo docker"]) {
      expect(() => parseEnv({ ...valid(), DOCKER_CMD: v }), v).toThrow(EnvValidationError);
    }
  });
});

describe("parseEnv", () => {
  it("accepts a complete development env and coerces types", () => {
    const env = parseEnv(valid());
    expect(env.API_PORT).toBe(4000);
    expect(env.ENABLE_ONLINE_PHARMACY).toBe(false);
    expect(env.S3_FORCE_PATH_STYLE).toBe(true);
    expect(env.CORS_ORIGINS).toContain("http://localhost:3000");
    expect(env.RAZORPAY_KEY_ID).toBeUndefined();
  });

  it("rejects a missing DATABASE_URL", () => {
    const e = valid();
    delete e.DATABASE_URL;
    expect(() => parseEnv(e)).toThrow(/DATABASE_URL/);
  });

  it("rejects a non-postgres DATABASE_URL", () => {
    expect(() => parseEnv({ ...valid(), DATABASE_URL: "mysql://x" })).toThrow(/DATABASE_URL/);
  });

  it("rejects a field encryption key that is not 32 bytes", () => {
    expect(() => parseEnv({ ...valid(), FIELD_ENCRYPTION_KEY: randomBytes(16).toString("base64") })).toThrow(/FIELD_ENCRYPTION_KEY/);
  });

  it("rejects a short session secret", () => {
    expect(() => parseEnv({ ...valid(), SESSION_SECRET: "short" })).toThrow(/SESSION_SECRET/);
  });

  it("requires all Razorpay keys when the razorpay provider is selected", () => {
    try {
      parseEnv({ ...valid(), PAYMENT_PROVIDER: "razorpay" });
      expect.unreachable();
    } catch (err) {
      const paths = (err as EnvValidationError).issues.map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining(["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"]));
    }
  });

  it("refuses mock payments and dev credentials in production", () => {
    expect(() => parseEnv({ ...valid(), NODE_ENV: "production" })).toThrow(/mock payment provider|development default credentials/);
  });

  it("refuses an app DATABASE_URL that uses the migration owner (least privilege)", () => {
    const e = valid();
    expect(() => parseEnv({ ...e, DATABASE_URL: e.MIGRATION_DATABASE_URL! })).toThrow(/least-privilege/);
  });

  it("in production, flags each dev-default credential and each non-https public URL separately", () => {
    try {
      parseEnv({ ...valid(), NODE_ENV: "production", PAYMENT_PROVIDER: "razorpay", RAZORPAY_KEY_ID: "k", RAZORPAY_KEY_SECRET: "s", RAZORPAY_WEBHOOK_SECRET: "w" });
      expect.unreachable();
    } catch (err) {
      const paths = (err as EnvValidationError).issues.map((i) => i.path);
      expect(paths).toEqual(
        expect.arrayContaining(["POSTGRES_PASSWORD", "APP_DB_PASSWORD", "JOBS_DB_PASSWORD", "S3_SECRET_KEY", "API_PUBLIC_URL", "CORS_ORIGINS", "PUBLIC_HOSPITAL_URL"]),
      );
    }
  });

  it("accepts a correctly configured production env", () => {
    const prod = {
      ...valid(),
      NODE_ENV: "production",
      PAYMENT_PROVIDER: "razorpay",
      RAZORPAY_KEY_ID: "rzp_live_x",
      RAZORPAY_KEY_SECRET: "s".repeat(20),
      RAZORPAY_WEBHOOK_SECRET: "w".repeat(20),
      POSTGRES_PASSWORD: "p".repeat(24),
      APP_DB_PASSWORD: "a".repeat(24),
      JOBS_DB_PASSWORD: "j".repeat(24),
      S3_SECRET_KEY: "k".repeat(24),
      DATABASE_URL: "postgresql://nmh_app:aaaaaaaaaaaaaaaaaaaaaaaa@db:5432/nmh",
      MIGRATION_DATABASE_URL: "postgresql://nmh:pppppppppppppppppppppppp@db:5432/nmh",
      JOBS_DATABASE_URL: "postgresql://nmh_jobs:jjjjjjjjjjjjjjjjjjjjjjjj@db:5432/nmh",
      API_PUBLIC_URL: "https://api.example.in",
      PUBLIC_HOSPITAL_URL: "https://hospital.example.in",
      PUBLIC_COLLEGE_URL: "https://college.example.in",
      CORS_ORIGINS: "https://hospital.example.in,https://college.example.in",
    };
    expect(parseEnv(prod).NODE_ENV).toBe("production");
  });

  it("the API env does not require, and does not return, owner or compose credentials", () => {
    const e = valid();
    for (const k of NON_API_KEYS) delete e[k];
    const api = parseApiEnv(e);
    expect(api.DATABASE_URL).toMatch(/nmh_app/);
    for (const k of NON_API_KEYS) expect(Object.keys(api)).not.toContain(k);
    // the full tooling env, by contrast, requires them
    expect(() => parseEnv(e)).toThrow(/MIGRATION_DATABASE_URL/);
  });

  it("loadApiEnv strips owner/compose secrets from process.env and never writes file values into it", () => {
    const dir = mkdtempSync(join(tmpdir(), "nmh-env-"));
    const file = join(dir, ".env");
    writeFileSync(file, Object.entries(valid()).map(([k, v]) => `${k}=${v}`).join("\n"));
    const saved = { ...process.env };
    try {
      process.env.MIGRATION_DATABASE_URL = "postgresql://nmh:owner-secret@db/nmh";
      process.env.POSTGRES_PASSWORD = "owner-secret";
      delete process.env.SESSION_SECRET;
      const api = loadApiEnv(file);
      expect(api.SESSION_SECRET.length).toBeGreaterThanOrEqual(32);
      expect(process.env.MIGRATION_DATABASE_URL).toBeUndefined();
      expect(process.env.POSTGRES_PASSWORD).toBeUndefined();
      expect(process.env.SESSION_SECRET).toBeUndefined(); // file values are not injected
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("requires TZ=UTC", () => {
    expect(() => parseEnv({ ...valid(), TZ: "Asia/Kolkata" })).toThrow(/TZ/);
  });

  it("never includes secret values in the error message", () => {
    const secret = "x".repeat(10);
    try {
      parseEnv({ ...valid(), SESSION_SECRET: secret });
      expect.unreachable();
    } catch (err) {
      expect(String((err as Error).message)).not.toContain(secret);
    }
  });
});
