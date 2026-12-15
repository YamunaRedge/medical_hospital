import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { createHmac } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import pino from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import { readExpressEnv } from "./config/env.ts";
import { PgConnection } from "./database/connection.ts";
import { createExpressApp } from "./express-app.ts";

let server: Server | null = null;
afterEach(async () => {
  if (server) await new Promise<void>((resolve) => server?.close(() => resolve()));
  server = null;
});

async function start(overrides: NodeJS.ProcessEnv = {}) {
  const env = readExpressEnv({ NODE_ENV: "test", CORS_ORIGINS: "http://localhost:3000", ...overrides });
  const db = new PgConnection(null);
  const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server?.once("listening", resolve));
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

function patientAccessToken(secret: string) {
  const head = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const body = Buffer.from(JSON.stringify({
    sub: "patient-user",
    sid: "patient-session",
    portal: "portal_patient",
    exp: Math.floor(Date.now() / 1000) + 60,
  })).toString("base64url");
  const signature = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
  return `${head}.${body}.${signature}`;
}

describe("Express foundation", () => {
  it("serves liveness without database configuration", async () => {
    const base = await start();
    const response = await fetch(`${base}/healthz`);
    expect(response.status).toBe(200);
    const body = await response.json() as Record<string, unknown>;
    expect(body.status).toBe("ok");
  });

  it("serves local uploads from the configured storage root at both media URLs", async () => {
    const storageRoot = await mkdtemp(path.join(os.tmpdir(), "nmh-upload-test-"));
    try {
      await mkdir(path.join(storageRoot, "mainbar"), { recursive: true });
      await writeFile(path.join(storageRoot, "mainbar", "banner.jpg"), Buffer.from("banner"));
      const base = await start({ LOCAL_STORAGE_PATH: storageRoot });

      for (const route of ["/nmh_uploads/mainbar/banner.jpg", "/assets/nmh-public/mainbar/banner.jpg"]) {
        const response = await fetch(`${base}${route}`);
        expect(response.status).toBe(200);
        expect(await response.text()).toBe("banner");
      }
    } finally {
      await rm(storageRoot, { recursive: true, force: true });
    }
  });

  it("serves repository image fallbacks when uploaded banner or poster files are missing", async () => {
    const base = await start();
    const urls = [
      `${base}/nmh_uploads/mainbar/missing-banner.jpg`,
      `${base}/nmh_uploads/popup-posters/missing-poster.png`,
      `${base}/assets/nmh-public/nmh-public/mainbar/missing-banner.jpg`,
    ];

    for (const url of urls) {
      const response = await fetch(url);
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toMatch(/^image\/(?:webp|svg\+xml)/);
      expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
    }
  });

  it("reports readiness not ready when database is not configured", async () => {
    const base = await start();
    const response = await fetch(`${base}/readyz`);
    expect(response.status).toBe(503);
    const body = await response.json() as { status: string; checks: { database: { ok: boolean } } };
    expect(body.status).toBe("not_ready");
    expect(body.checks.database.ok).toBe(false);
  });

  it("exposes readiness under the existing /v1/health prefix", async () => {
    const base = await start();
    const response = await fetch(`${base}/v1/health`);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ status: "not_ready", checks: { database: { ok: false } } });
  });

  it("returns the existing not-found shape and request id", async () => {
    const base = await start();
    const response = await fetch(`${base}/missing`, { headers: { "x-request-id": "test-request-123" } });
    expect(response.status).toBe(404);
    expect(response.headers.get("x-request-id")).toBe("test-request-123");
    expect(await response.json()).toMatchObject({ code: "not_found", message: "Route not found", requestId: "test-request-123" });
  });

  it("serves foundation OpenAPI 3.1", async () => {
    const base = await start();
    const response = await fetch(`${base}/openapi.json`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ openapi: "3.1.0", paths: { "/healthz": expect.any(Object) } });
  });

  it("refuses an origin outside the configured CORS allowlist", async () => {
    const base = await start();
    const response = await fetch(`${base}/healthz`, { headers: { origin: "https://untrusted.example" } });
    expect(response.status).toBe(403);
  });

  it("allows the local Admin origin in development", async () => {
    const base = await start();
    const response = await fetch(`${base}/healthz`, { headers: { origin: "http://localhost:3110" } });
    expect(response.status).toBe(200);
  });

  it("does not cache readiness responses", async () => {
    const base = await start();
    const response = await fetch(`${base}/readyz`);
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("maps malformed JSON to a safe 400 response", async () => {
    const base = await start();
    const response = await fetch(`${base}/healthz`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "bad_request", requestId: expect.any(String) });
  });

  it("validates the Express admin login contract before database lookup", async () => {
    const base = await start();
    const response = await fetch(`${base}/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ identifier: "x", password: "", portal: "portal_admin" }),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "validation_failed" });
  });

  it("rejects unauthenticated Express admin session lookup", async () => {
    const base = await start();
    const response = await fetch(`${base}/v1/auth/me`, {
      headers: { "x-nmh-portal": "portal_admin" },
    });
    expect(response.status).toBe(401);
  });

  it("returns a demo OTP response for the patient mobile sign-in flow", async () => {
    const env = readExpressEnv({
      NODE_ENV: "development",
      CORS_ORIGINS: "http://localhost:3000",
      JWT_SECRET: "express-test-secret",
    });
    const db = new PgConnection(null);
    db.query = vi.fn().mockResolvedValue({ rows: [], rowCount: 1 }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/auth/otp/request`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mobile: "9059081520" }),
    });
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({
      status: "sent",
      expiresInSeconds: 300,
      demoCode: "123456",
    });
  });

  it("does not expose OTP request database errors in logs or responses", async () => {
    const env = readExpressEnv({ NODE_ENV: "test", JWT_SECRET: "express-test-secret" });
    const db = new PgConnection(null);
    const proxyTrap = vi.fn((): never => {
      throw new Error("sensitive getter failure");
    });
    db.query = vi.fn(async () => {
      throw new Proxy({}, {
        get() {
          proxyTrap();
        },
        getPrototypeOf() {
          return proxyTrap();
        },
      });
    }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/v1/auth/otp/request`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mobile: "9059081520" }),
      });
      expect(response.status).toBe(500);
      expect(await response.json()).toMatchObject({ code: "internal_error", message: "Internal error" });
      expect(errorLog).toHaveBeenCalledWith("patient_otp_request_internal_error", {
        errorType: "object",
      });
      expect(proxyTrap).not.toHaveBeenCalled();
      expect(JSON.stringify(errorLog.mock.calls)).not.toContain("sensitive getter failure");
    } finally {
      errorLog.mockRestore();
    }
  });

  it("rejects unauthenticated patient lab orders", async () => {
    const base = await start();
    const response = await fetch(`${base}/v1/my/lab-orders`, {
      headers: { "x-nmh-portal": "portal_patient" },
    });
    expect(response.status).toBe(401);
  });

  it("returns patient-owned and family bills in the billing API shape", async () => {
    const secret = "express-test-secret";
    const env = readExpressEnv({ NODE_ENV: "test", JWT_SECRET: secret });
    const db = new PgConnection(null);
    db.query = vi.fn(async (sql: string) => {
      if (sql.includes('select id from "Session"')) return { rows: [{ id: "patient-session" }], rowCount: 1 };
      if (sql.includes('select u.id,u.status,u."displayName"')) {
        return { rows: [{ id: "patient-user", status: "active", displayName: "Test Patient", preferredLocale: "te", patientId: "patient-1" }], rowCount: 1 };
      }
      if (sql.includes('select r.key from "Role"')) return { rows: [{ key: "patient" }], rowCount: 1 };
      if (sql.includes("select distinct p.key")) return { rows: [], rowCount: 0 };
      if (sql.includes('select ("enabledAt" is not null) as enabled')) return { rows: [], rowCount: 0 };
      if (sql.includes('from "Bill" b')) {
        return {
          rows: [{
            id: "bill-1", billNo: "B-1", patientId: "family-1", visitId: null, storeOrderId: null,
            status: "open", totalPaise: 10000, discountPaise: 500, paidPaise: 2000, refundedPaise: 0,
            createdAt: new Date("2026-01-01T00:00:00.000Z"),
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('from "BillLine"')) {
        return {
          rows: [{
            id: "line-1", billId: "bill-1", type: "consultation", description: "Consultation",
            refType: null, refId: null, qty: 1, unitPricePaise: 10000, gstPaise: 0,
            amountPaise: 10000, createdAt: new Date("2026-01-01T00:00:00.000Z"),
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('from "Payment" p')) {
        return {
          rows: [{
            id: "payment-1", billId: "bill-1", method: "cash", amountPaise: 2000, status: "succeeded",
            createdAt: new Date("2026-01-02T00:00:00.000Z"), receiptNo: 7,
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('from "Refund"')) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 0 };
    }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/my/bills`, {
      headers: { cookie: `nmh_at_portal_patient=${patientAccessToken(secret)}` },
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [{
        id: "bill-1",
        billNo: "B-1",
        patientId: "family-1",
        visitId: null,
        storeOrderId: null,
        status: "open",
        totalPaise: 10000,
        discountPaise: 500,
        paidPaise: 2000,
        refundedPaise: 0,
        duePaise: 7500,
        createdAt: "2026-01-01T00:00:00.000Z",
        lines: [{
          id: "line-1",
          type: "consultation",
          description: "Consultation",
          refType: null,
          refId: null,
          qty: 1,
          unitPricePaise: 10000,
          gstPaise: 0,
          amountPaise: 10000,
        }],
        payments: [{
          id: "payment-1",
          method: "cash",
          amountPaise: 2000,
          status: "succeeded",
          createdAt: "2026-01-02T00:00:00.000Z",
          receiptNo: 7,
          refunds: [],
        }],
      }],
    });
    const billQuery = vi.mocked(db.query).mock.calls.find(([sql]) => String(sql).includes('from "Bill" b'));
    expect(billQuery?.[0]).toContain('where b."patientId"=$1');
    expect(billQuery?.[0]).toContain('where fl."ownerPatientId"=$1 and fl."memberPatientId"=b."patientId"');
    expect(billQuery?.[1]).toEqual(["patient-1"]);
  });

  it("rejects patient bills from a revoked session before querying billing data", async () => {
    const secret = "express-test-secret";
    const env = readExpressEnv({ NODE_ENV: "test", JWT_SECRET: secret });
    const db = new PgConnection(null);
    db.query = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/my/bills`, {
      headers: { cookie: `nmh_at_portal_patient=${patientAccessToken(secret)}` },
    });

    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ code: "session_expired" });
    expect(db.query).toHaveBeenCalledTimes(1);
    expect(db.query).not.toHaveBeenCalledWith(expect.stringContaining('from "Bill" b'), expect.anything());
  });

  it("does not expose OTP database errors in logs or responses", async () => {
    const secret = "express-test-secret";
    const env = readExpressEnv({ NODE_ENV: "test", JWT_SECRET: secret });
    const db = new PgConnection(null);
    db.query = vi.fn(async (sql: string) => {
      if (sql.includes('select id,"codeHash"')) throw new Error("sensitive database failure");
      return { rows: [], rowCount: 0 };
    }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const errorLog = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      const response = await fetch(`http://127.0.0.1:${address.port}/v1/auth/otp/verify`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ mobile: "9059081520", code: "123456", portal: "portal_patient" }),
      });
      expect(response.status).toBe(500);
      expect(await response.json()).toMatchObject({ code: "internal_error", message: "Internal error" });
      expect(errorLog).toHaveBeenCalledWith("patient_otp_verify_internal_error", {
        errorType: "object",
      });
      expect(JSON.stringify(errorLog.mock.calls)).not.toContain("sensitive database failure");
    } finally {
      errorLog.mockRestore();
    }
  });

  it("rejects unauthenticated patient profile access", async () => {
    const base = await start();
    const response = await fetch(`${base}/v1/patients/patient-1`);
    expect(response.status).toBe(401);
  });

  it("validates patient registration before database work", async () => {
    const base = await start();
    const response = await fetch(`${base}/v1/patients`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "", gender: "invalid" }),
    });
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: "validation_failed" });
  });

  it("rejects unauthenticated patient family and history access", async () => {
    const base = await start();
    const family = await fetch(`${base}/v1/patients/patient-1/family`);
    expect(family.status).toBe(401);
    const history = await fetch(`${base}/v1/patients/patient-1/history`);
    expect(history.status).toBe(401);
  });

  it("returns an authenticated patient's own profile", async () => {
    const secret = "express-test-secret";
    const env = readExpressEnv({ NODE_ENV: "test", JWT_SECRET: secret });
    const db = new PgConnection(null);
    db.query = vi.fn(async (sql: string) => {
      if (sql.includes('select id from "Session"')) return { rows: [{ id: "patient-session" }], rowCount: 1 };
      if (sql.includes('select u.id,u.status,u."displayName"')) {
        return { rows: [{ id: "patient-user", status: "active", displayName: "Test Patient", preferredLocale: "te", patientId: "patient-1" }], rowCount: 1 };
      }
      if (sql.includes('select r.key from "Role"')) return { rows: [{ key: "patient" }], rowCount: 1 };
      if (sql.includes("select distinct p.key")) return { rows: [{ key: "file.upload.prescription" }], rowCount: 1 };
      if (sql.includes('select ("enabledAt" is not null) as enabled')) return { rows: [{ enabled: false }], rowCount: 1 };
      if (sql.includes('from "Patient"') && sql.includes("where id=$1")) {
        return {
          rows: [{
            id: "patient-1", uhid: "NMH-2026-000001", name: "Test Patient", nameTe: null,
            dob: null, ageYears: 30, gender: "unspecified", mobile: "9059081520",
            villageTown: null, district: null, preferredLocale: "te", mergedIntoId: null,
            createdAt: new Date("2026-01-01T00:00:00.000Z"),
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/patients/patient-1`, {
      headers: { cookie: `nmh_at_portal_patient=${patientAccessToken(secret)}` },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id: "patient-1", uhid: "NMH-2026-000001", name: "Test Patient" });
  });

  it("does not allow a patient to open another patient's profile", async () => {
    const secret = "express-test-secret";
    const env = readExpressEnv({ NODE_ENV: "test", JWT_SECRET: secret });
    const db = new PgConnection(null);
    db.query = vi.fn(async (sql: string) => {
      if (sql.includes('select id from "Session"')) return { rows: [{ id: "patient-session" }], rowCount: 1 };
      if (sql.includes('select u.id,u.status,u."displayName"')) {
        return { rows: [{ id: "patient-user", status: "active", displayName: "Test Patient", preferredLocale: "te", patientId: "patient-1" }], rowCount: 1 };
      }
      if (sql.includes('select r.key from "Role"')) return { rows: [{ key: "patient" }], rowCount: 1 };
      if (sql.includes("select distinct p.key")) return { rows: [], rowCount: 0 };
      if (sql.includes('select ("enabledAt" is not null) as enabled')) return { rows: [{ enabled: false }], rowCount: 1 };
      if (sql.includes('select id from "FamilyLink"')) return { rows: [], rowCount: 0 };
      return { rows: [], rowCount: 0 };
    }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/patients/patient-2`, {
      headers: { cookie: `nmh_at_portal_patient=${patientAccessToken(secret)}` },
    });
    expect(response.status).toBe(404);
  });

  it("rejects unauthenticated clinical visit creation and note creation", async () => {
    const base = await start();
    const visit = await fetch(`${base}/v1/visits/walk-in`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ patientId: "patient-1", departmentId: "dept-1", type: "walkin" }),
    });
    expect(visit.status).toBe(401);

    const note = await fetch(`${base}/v1/visits/visit-1/notes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ body: "Consultation note" }),
    });
    expect(note.status).toBe(401);
  });

  it("rejects unauthenticated laboratory orders and report downloads", async () => {
    const base = await start();
    const orders = await fetch(`${base}/v1/lab/orders`);
    expect(orders.status).toBe(401);
    const mine = await fetch(`${base}/v1/my/lab-orders`);
    expect(mine.status).toBe(401);
    const report = await fetch(`${base}/v1/lab/reports/report-1/download`);
    expect(report.status).toBe(401);
  });

  it("rejects unauthenticated laboratory sample and result writes", async () => {
    const base = await start();
    const sample = await fetch(`${base}/v1/lab/orders/order-1/samples`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sampleType: "blood" }),
    });
    expect(sample.status).toBe(401);
    const result = await fetch(`${base}/v1/lab/orders/order-1/results`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ items: [{ labOrderItemId: "item-1", values: [{ name: "Hemoglobin", value: "13.5" }] }] }),
    });
    expect(result.status).toBe(401);
  });

  it("rejects unauthenticated pharmacy inventory reads and stock writes", async () => {
    const base = await start();
    const medicines = await fetch(`${base}/v1/pharmacy/medicines`);
    expect(medicines.status).toBe(401);
    const receive = await fetch(`${base}/v1/pharmacy/stock/receive`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ medicineId: "medicine-1", batchNo: "BATCH-01", expiryDate: "2027-12-31", qty: 10, costPaise: 1000, mrpPaise: 1500 }),
    });
    expect(receive.status).toBe(401);
  });

  it("rejects unauthenticated prescription and dispensing routes", async () => {
    const base = await start();
    const prescriptions = await fetch(`${base}/v1/pharmacy/prescriptions`);
    expect(prescriptions.status).toBe(401);
    const dispensing = await fetch(`${base}/v1/pharmacy/orders/order-1/collect`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "idempotency-key": "dispense-test-key",
      },
      body: JSON.stringify({ pickupCode: "ABC234" }),
    });
    expect(dispensing.status).toBe(401);
  });

  it("rejects unauthenticated Admin badges", async () => {
    const base = await start();
    const response = await fetch(`${base}/v1/admin/badges`);
    expect(response.status).toBe(401);
  });

  it("rejects an invalid public doctors department filter", async () => {
    const base = await start();
    const response = await fetch(`${base}/v1/public/doctors?department=INVALID`);
    expect(response.status).toBe(400);
  });

  it("serves the public service categories contract", async () => {
    const env = readExpressEnv({ NODE_ENV: "test", CORS_ORIGINS: "http://localhost:3000" });
    const db = new PgConnection(null);
    db.query = vi.fn().mockResolvedValue({
      rows: [{ id: "cat-1", slug: "diagnostics", nameTe: "నిర్ధారణలు", nameEn: "Diagnostics", iconKey: "scan", sortOrder: 0 }],
    }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/public/service-categories`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      items: [{ id: "cat-1", slug: "diagnostics", nameTe: "నిర్ధారణలు", nameEn: "Diagnostics", iconKey: "scan", sortOrder: 0 }],
    });
  });

  it("rejects invalid public services query parameters", async () => {
    const base = await start();
    const response = await fetch(`${base}/v1/public/services?category=INVALID`);
    expect(response.status).toBe(400);
  });

  it("serves database-backed public lab categories", async () => {
    const env = readExpressEnv({ NODE_ENV: "test", CORS_ORIGINS: "http://localhost:3000" });
    const db = new PgConnection(null);
    db.query = vi.fn().mockResolvedValue({
      rows: [{ id: "lab-1", slug: "hematology", nameTe: "రక్త పరీక్షలు", nameEn: "Hematology", sortOrder: 1 }],
    }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/public/lab-categories`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ items: [{ slug: "hematology" }] });
  });

  it("returns local filesystem gallery fallbacks from an empty database", async () => {
    const env = readExpressEnv({ NODE_ENV: "test", CORS_ORIGINS: "http://localhost:3000" });
    const db = new PgConnection(null);
    db.query = vi.fn().mockResolvedValue({ rows: [] }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/public/gallery?site=hospital`);
    expect(response.status).toBe(200);
    const body = await response.json() as { items: Array<{ id: string; media: { url: string } }> };
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.every((item) => item.media.url.startsWith("/assets/photos/"))).toBe(true);
  });

  it("serves database-backed public search results", async () => {
    const env = readExpressEnv({ NODE_ENV: "test", CORS_ORIGINS: "http://localhost:3000" });
    const db = new PgConnection(null);
    db.query = vi.fn().mockResolvedValue({
      rows: [{ type: "department", id: "dept-1", slug: "cardiology", titleTe: "కార్డియాలజీ", titleEn: "Cardiology" }],
    }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;
    const response = await fetch(`http://127.0.0.1:${address.port}/v1/public/search?q=heart&limit=10`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      q: "heart",
      hits: [{ type: "department", slug: "cardiology", titleEn: "Cardiology" }],
    });
  });

  it("returns medicine form counts and substitutes in medicine detail", async () => {
    const env = readExpressEnv({ NODE_ENV: "test", CORS_ORIGINS: "http://localhost:3000" });
    const db = new PgConnection(null);
    db.query = vi.fn(async (sql: string) => {
      if (sql.includes('COUNT(*)::text AS "count"')) {
        return { rows: [{ form: "tablet", count: "12" }], rowCount: 1 };
      }
      if (sql.includes('AND "strength" = $2')) {
        return { rows: [{ id: "medicine-2", slug: "alt", brandName: "Alt", brandNameTe: "Alt", strength: "500mg", inStock: true }], rowCount: 1 };
      }
      if (sql.includes('FROM "Medicine"') && sql.includes('WHERE "slug" = $1')) {
        return {
          rows: [{
            id: "medicine-1", slug: "paracetamol", genericName: "Paracetamol", brandName: "Calpol",
            brandNameTe: "కాల్‌పోల్", strength: "500mg", form: "tablet", rxRequired: false, mrpPaise: 5000,
            inStock: true,
          }],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    }) as never;
    const app = createExpressApp({ env, db, log: pino({ enabled: false }) });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server?.once("listening", resolve));
    const address = server.address() as AddressInfo;

    const forms = await fetch(`http://127.0.0.1:${address.port}/v1/public/medicine-forms`);
    expect(forms.status).toBe(200);
    expect(await forms.json()).toEqual({ items: [{ form: "tablet", count: 12 }] });

    const detail = await fetch(`http://127.0.0.1:${address.port}/v1/public/medicines/paracetamol`);
    expect(detail.status).toBe(200);
    expect(await detail.json()).toMatchObject({
      slug: "paracetamol",
      substitutes: [{ slug: "alt", brandName: "Alt" }],
    });
  });

});
