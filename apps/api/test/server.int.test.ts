/**
 * Starts the real built server process against the docker-compose Postgres and
 * Redis and checks /healthz and /readyz over HTTP.
 * Precondition: `pnpm build` and `pnpm db:migrate` have run; .env exists.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Liveness, Readiness } from "@nmh/contracts";

const apiRoot = fileURLToPath(new URL("..", import.meta.url));
const port = 4900 + Math.floor(Math.random() * 90);
const base = `http://127.0.0.1:${port}`;
let proc: ChildProcess;
let output = "";

async function waitForUp(timeoutMs: number) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    try {
      const r = await fetch(`${base}/healthz`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`API did not start in ${timeoutMs} ms. Output:\n${output}`);
}

beforeAll(async () => {
  proc = spawn(process.execPath, ["dist/server.js"], {
    cwd: apiRoot,
    env: { ...process.env, API_PORT: String(port), API_HOST: "127.0.0.1", LOG_LEVEL: "info" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  proc.stdout?.on("data", (d) => (output += String(d)));
  proc.stderr?.on("data", (d) => (output += String(d)));
  await waitForUp(30_000);
});

afterAll(() => {
  proc?.kill();
});

describe("real server", () => {
  it("GET /healthz is 200", async () => {
    const r = await fetch(`${base}/healthz`);
    expect(r.status).toBe(200);
    Liveness.parse(await r.json());
  });

  it("GET /readyz is 200 with database and redis ok", async () => {
    const r = await fetch(`${base}/readyz`);
    const body = Readiness.parse(await r.json());
    expect(r.status, JSON.stringify(body)).toBe(200);
    expect(body.checks.database.ok).toBe(true);
    expect(body.checks.redis.ok).toBe(true);
  });

  it("serves the OpenAPI document at /docs/json", async () => {
    const r = await fetch(`${base}/docs/json`);
    expect(r.status).toBe(200);
    const spec = (await r.json()) as { openapi: string };
    expect(spec.openapi).toBe("3.1.0");
  });

  it("the built server answers /v1 routes against the real database (unknown user -> 401, standard error body)", async () => {
    const r = await fetch(`${base}/v1/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ identifier: `nobody-${port}`, password: "not-a-real-password", portal: "portal_admin" }),
    });
    expect(r.status).toBe(401);
    expect(await r.json()).toMatchObject({ code: "invalid_credentials", requestId: expect.any(String) });
  });

  it("the built worker (dist/worker.js) starts, connects as nmh_jobs and shuts down cleanly", async () => {
    let out = "";
    const w = spawn(process.execPath, ["dist/worker.js"], { cwd: apiRoot, env: { ...process.env, LOG_LEVEL: "info" }, stdio: ["ignore", "pipe", "pipe"] });
    w.stdout?.on("data", (d) => (out += String(d)));
    w.stderr?.on("data", (d) => (out += String(d)));
    const until = Date.now() + 30_000;
    while (!out.includes("worker started") && Date.now() < until && w.exitCode === null) await new Promise((r) => setTimeout(r, 200));
    expect(out, out).toContain("worker started");
    w.kill("SIGTERM");
    await new Promise((r) => w.once("exit", r));
    for (const k of ["SESSION_SECRET", "JOBS_DB_PASSWORD", "JOBS_DATABASE_URL", "S3_SECRET_KEY"]) {
      const v = process.env[k];
      if (v) expect(out.includes(v), `${k} leaked into worker logs`).toBe(false);
    }
  });

  it("logs contain no secrets: env secrets, auth headers, cookies or connection strings", async () => {
    // Send requests carrying canary credentials, then inspect everything the process logged.
    await fetch(`${base}/healthz`, { headers: { authorization: "Bearer canary-bearer-7f3a", cookie: "nmh_sess=canary-cookie-9b1c" } });
    await fetch(`${base}/nope?mobile=9876543210`);
    await new Promise((r) => setTimeout(r, 300));
    expect(output.length).toBeGreaterThan(0); // the server did log
    for (const k of ["SESSION_SECRET", "FIELD_ENCRYPTION_KEY", "POSTGRES_PASSWORD", "APP_DB_PASSWORD", "JOBS_DB_PASSWORD", "S3_SECRET_KEY", "DATABASE_URL"]) {
      const v = process.env[k];
      if (v) expect(output.includes(v), `${k} leaked into logs`).toBe(false);
    }
    for (const canary of ["canary-bearer-7f3a", "canary-cookie-9b1c"]) expect(output).not.toContain(canary);
  });
});
