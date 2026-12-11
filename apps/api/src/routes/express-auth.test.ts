import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import pino from "pino";
import { hash, type Algorithm } from "@node-rs/argon2";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readExpressEnv } from "../config/env.ts";
import { PgConnection } from "../database/connection.ts";
import { FieldCipher } from "../lib/crypto.ts";
import { base32Encode, totpAt } from "../lib/totp.ts";
import { createExpressApp } from "../express-app.ts";

let server: Server | null = null;

afterEach(async () => {
  if (server) await new Promise<void>((resolve) => server?.close(() => resolve()));
  server = null;
});

async function loginApp(options: { totpEnabled: boolean; allowTotpUse?: boolean; demoOtp?: string; lockAfterSecondFactorFailures?: number }) {
  const passwordHash = await hash("Express-auth-test-password", {
    algorithm: 2 as Algorithm,
    memoryCost: 19_456,
    timeCost: 2,
    parallelism: 1,
  });
  const secret = Buffer.from("12345678901234567890");
  const cipherKey = Buffer.alloc(32, 7).toString("base64");
  const cipher = new FieldCipher("test-key", { "test-key": cipherKey });
  const secretEnc = cipher.encrypt(base32Encode(secret), "totp:test-user");
  const queries: string[] = [];
  let secondFactorFailures = 0;
  const db = new PgConnection(null);
  db.query = vi.fn(async (sql: string) => {
    queries.push(sql);
    if (sql.includes('select u.id,u.status,u."passwordHash"')) {
      return { rows: [{ id: "test-user", status: "active", passwordHash, failedLoginCount: 0, lockedUntil: null }], rowCount: 1 };
    }
    if (sql.includes('select u.id,u.status,u."displayName"')) {
      return { rows: [{ id: "test-user", status: "active", displayName: "Test Admin", preferredLocale: "te", patientId: null }], rowCount: 1 };
    }
    if (sql.includes('select r.key from "Role"')) return { rows: [{ key: "super_admin" }], rowCount: 1 };
    if (sql.includes("select distinct p.key")) return { rows: [{ key: "catalog.edit" }], rowCount: 1 };
    if (sql.includes('select ("enabledAt" is not null) as enabled')) {
      return { rows: [{ enabled: options.totpEnabled }], rowCount: 1 };
    }
    if (sql.includes('select "secretEnc" from "TotpSecret"')) {
      return { rows: [{ secretEnc }], rowCount: 1 };
    }
    if (sql.includes('update "TotpSecret" set "lastUsedStep"')) {
      return { rows: options.allowTotpUse === false ? [] : [{ userId: "test-user" }], rowCount: options.allowTotpUse === false ? 0 : 1 };
    }
    if (sql.includes('update "User"') && sql.includes("as locked")) {
      secondFactorFailures += 1;
      return {
        rows: [{ locked: secondFactorFailures >= (options.lockAfterSecondFactorFailures ?? Number.POSITIVE_INFINITY) }],
        rowCount: 1,
      };
    }
    return { rows: [], rowCount: 1 };
  }) as never;
  const env = readExpressEnv({
    NODE_ENV: options.demoOtp ? "development" : "test",
    JWT_SECRET: "express-auth-test-jwt-secret",
    FIELD_ENCRYPTION_KEY_ID: "test-key",
    FIELD_ENCRYPTION_KEY: cipherKey,
    DEMO_OTP: options.demoOtp,
  });
  const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server?.once("listening", resolve));
  const address = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${address.port}/v1/auth/login`,
    passwordHash,
    secret,
    queries,
  };
}

async function requestLogin(url: string, password: string, totp?: string) {
  return fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ identifier: "demo.superadmin", password, portal: "portal_admin", ...(totp ? { totp } : {}) }),
  });
}

describe("Express admin two-step authentication", () => {
  it("verifies and consumes an enabled TOTP step before creating a session", async () => {
    const app = await loginApp({ totpEnabled: true });
    const code = totpAt(app.secret, Date.now());
    const response = await requestLogin(app.url, "Express-auth-test-password", code);
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("nmh_rt_portal_admin=");
    expect(app.queries.some((sql) => sql.includes('update "TotpSecret" set "lastUsedStep"'))).toBe(true);
    expect(app.queries.some((sql) => sql.includes('insert into "Session"'))).toBe(true);
  });

  it("rejects a wrong TOTP without creating a session", async () => {
    const app = await loginApp({ totpEnabled: true });
    const validCodes = [-1, 0, 1].map((delta) => totpAt(app.secret, Date.now() + delta * 30_000));
    let wrong = "000000";
    while (validCodes.includes(wrong)) wrong = String((Number(wrong) + 1) % 1_000_000).padStart(6, "0");
    const response = await requestLogin(app.url, "Express-auth-test-password", wrong);
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "invalid_credentials" });
    expect(app.queries.some((sql) => sql.includes('insert into "Session"'))).toBe(false);
    expect(app.queries.some((sql) => sql.includes("'bad_totp'"))).toBe(true);
  });

  it("locks after five failed second-factor attempts using the database counter", async () => {
    const app = await loginApp({ totpEnabled: true, lockAfterSecondFactorFailures: 5 });
    const validCodes = [-1, 0, 1].map((delta) => totpAt(app.secret, Date.now() + delta * 30_000));
    let wrong = "000000";
    while (validCodes.includes(wrong)) wrong = String((Number(wrong) + 1) % 1_000_000).padStart(6, "0");

    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await requestLogin(app.url, "Express-auth-test-password", wrong);
      expect(response.status).toBe(401);
    }
    const locked = await requestLogin(app.url, "Express-auth-test-password", wrong);
    expect(await locked.json()).toMatchObject({ code: "account_locked" });
    expect(app.queries.some((sql) => sql.includes('"failedLoginCount">=4'))).toBe(true);
  });

  it("rejects a TOTP step that another login already consumed", async () => {
    const app = await loginApp({ totpEnabled: true, allowTotpUse: false });
    const response = await requestLogin(app.url, "Express-auth-test-password", totpAt(app.secret, Date.now()));
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "invalid_credentials" });
    expect(app.queries.some((sql) => sql.includes('insert into "Session"'))).toBe(false);
  });

  it("requires the development demo code when no authenticator is configured", async () => {
    const app = await loginApp({ totpEnabled: false, demoOtp: "654321" });
    const missing = await requestLogin(app.url, "Express-auth-test-password");
    expect(missing.status).toBe(401);
    expect(await missing.json()).toMatchObject({ code: "totp_required", details: { demoCode: "654321" } });
    const accepted = await requestLogin(app.url, "Express-auth-test-password", "654321");
    expect(accepted.status).toBe(200);
  });
});
