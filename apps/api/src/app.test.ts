import { afterEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { ErrorResponse, Liveness, Readiness } from "@nmh/contracts";
import { buildApp, LOG_REDACT_PATHS } from "./app.ts";

let app: FastifyInstance | undefined;
afterEach(async () => {
  await app?.close();
  app = undefined;
});

const ok = async () => undefined;
const refused = async () => {
  throw Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432 password=secret"), { code: "ECONNREFUSED" });
};
const hangs = () => new Promise<void>(() => undefined);

async function make(probes: { database: () => Promise<void>; redis: () => Promise<void> }, probeTimeoutMs = 200) {
  app = await buildApp({ version: "9.9.9", probes, probeTimeoutMs, docs: false });
  return app;
}

describe("GET /healthz", () => {
  it("returns liveness without touching dependencies", async () => {
    const a = await make({ database: refused, redis: refused });
    const res = await a.inject({ method: "GET", url: "/healthz" });
    expect(res.statusCode).toBe(200);
    const body = Liveness.parse(res.json());
    expect(body.version).toBe("9.9.9");
    expect(res.headers["x-request-id"]).toBeTruthy();
  });
});

describe("GET /readyz", () => {
  it("is 200 ready when database and redis respond", async () => {
    const a = await make({ database: ok, redis: ok });
    const res = await a.inject({ method: "GET", url: "/readyz" });
    expect(res.statusCode).toBe(200);
    const body = Readiness.parse(res.json());
    expect(body.status).toBe("ready");
    expect(body.checks.database.ok && body.checks.redis.ok).toBe(true);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("is 503 when the database is down, naming only an error code (no connection details)", async () => {
    const a = await make({ database: refused, redis: ok });
    const res = await a.inject({ method: "GET", url: "/readyz" });
    expect(res.statusCode).toBe(503);
    const body = Readiness.parse(res.json());
    expect(body.status).toBe("not_ready");
    expect(body.checks.database).toMatchObject({ ok: false, error: "ECONNREFUSED" });
    expect(res.body).not.toMatch(/password|5432|127\.0\.0\.1/);
  });

  it("is 503 when redis is down", async () => {
    const a = await make({ database: ok, redis: refused });
    const res = await a.inject({ method: "GET", url: "/readyz" });
    expect(res.statusCode).toBe(503);
    expect(Readiness.parse(res.json()).checks.redis.ok).toBe(false);
  });

  it("is 503 with TIMEOUT when a dependency hangs, within the probe timeout", async () => {
    const a = await make({ database: hangs, redis: ok }, 150);
    const t0 = Date.now();
    const res = await a.inject({ method: "GET", url: "/readyz" });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(res.statusCode).toBe(503);
    expect(Readiness.parse(res.json()).checks.database.error).toBe("TIMEOUT");
  });

  it("recovers to 200 when the dependency comes back", async () => {
    let up = false;
    const a = await make({ database: async () => { if (!up) await refused(); }, redis: ok });
    expect((await a.inject({ method: "GET", url: "/readyz" })).statusCode).toBe(503);
    up = true;
    expect((await a.inject({ method: "GET", url: "/readyz" })).statusCode).toBe(200);
  });

  it("/v1/health mirrors readiness", async () => {
    const a = await make({ database: ok, redis: ok });
    expect((await a.inject({ method: "GET", url: "/v1/health" })).statusCode).toBe(200);
  });
});

describe("request ids and errors", () => {
  it("echoes a well-formed x-request-id and replaces a malformed one", async () => {
    const a = await make({ database: ok, redis: ok });
    const good = await a.inject({ method: "GET", url: "/healthz", headers: { "x-request-id": "trace-abc-12345" } });
    expect(good.headers["x-request-id"]).toBe("trace-abc-12345");
    const bad = await a.inject({ method: "GET", url: "/healthz", headers: { "x-request-id": "<script>alert(1)</script>" } });
    expect(bad.headers["x-request-id"]).not.toContain("<");
  });

  it("unknown routes return the standard error format", async () => {
    const a = await make({ database: ok, redis: ok });
    const res = await a.inject({ method: "GET", url: "/nope", headers: { "x-request-id": "req-1234567" } });
    expect(res.statusCode).toBe(404);
    expect(ErrorResponse.parse(res.json())).toEqual({ code: "not_found", message: "Route not found", requestId: "req-1234567" });
  });
});

describe("plugin errors keep their meaning", () => {
  it.each([
    [401, "unauthenticated"],
    [403, "forbidden"],
    [429, "rate_limited"],
    [418, "bad_request"],
  ])("status %i maps to %s without leaking the message", async (status, code) => {
    const a = await make({ database: ok, redis: ok });
    a.get("/boom", async () => {
      throw Object.assign(new Error("internal detail: user 9876543210"), { statusCode: status });
    });
    const res = await a.inject({ method: "GET", url: "/boom" });
    expect(res.statusCode).toBe(status === 418 ? 400 : status);
    expect(res.json().code).toBe(code);
    expect(res.body).not.toContain("9876543210");
  });

  it("unexpected errors are 500 internal_error with no detail", async () => {
    const a = await make({ database: ok, redis: ok });
    a.get("/crash", async () => {
      throw new Error("db password=hunter2");
    });
    const res = await a.inject({ method: "GET", url: "/crash" });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toMatchObject({ code: "internal_error", message: "Internal error" });
    expect(res.body).not.toContain("hunter2");
  });
});

describe("logging", () => {
  it("redacts secrets and personal data at top level and two levels deep", async () => {
    const lines: string[] = [];
    app = await buildApp({
      version: "t",
      probes: { database: ok, redis: ok },
      logger: {
        level: "info",
        redact: { paths: LOG_REDACT_PATHS, censor: "[redacted]" },
        stream: { write: (s: string) => void lines.push(s) },
      },
    });
    app.log.info({ password: "canary-pw", user: { otp: "481516", mobile: "9876543210" }, deep: { x: { token: "canary-tok" } } }, "probe");
    await app.inject({ method: "GET", url: "/healthz", headers: { authorization: "Bearer canary-bearer", cookie: "sid=canary-cookie" } });
    const out = lines.join("");
    for (const secret of ["canary-pw", "481516", "9876543210", "canary-tok", "canary-bearer", "canary-cookie"]) {
      expect(out, secret).not.toContain(secret);
    }
    expect(out).toContain("[redacted]");
  });
});

describe("docs exposure", () => {
  it("does not serve Swagger UI unless explicitly enabled", async () => {
    const a = await make({ database: ok, redis: ok });
    expect((await a.inject({ method: "GET", url: "/docs" })).statusCode).toBe(404);
  });
  it("serves Swagger UI and the JSON spec when enabled", async () => {
    app = await buildApp({ version: "t", probes: { database: ok, redis: ok }, docs: true });
    expect((await app.inject({ method: "GET", url: "/docs/json" })).statusCode).toBe(200);
  });
});

describe("OpenAPI", () => {
  it("generates an OpenAPI 3.1 document that includes the health routes", async () => {
    const a = await make({ database: ok, redis: ok });
    await a.ready();
    const spec = a.swagger() as { openapi: string; paths: Record<string, unknown> };
    expect(spec.openapi).toBe("3.1.0");
    expect(Object.keys(spec.paths).sort()).toEqual(["/healthz", "/readyz", "/v1/health"]);
  });
});
