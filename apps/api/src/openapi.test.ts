/**
 * The OpenAPI document served at /docs is valid OpenAPI 3.1 and describes exactly the routes
 * the app implements: no undocumented route, no documented route that does not exist.
 */
import SwaggerParser from "@apidevtools/swagger-parser";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "./app.ts";
import { offlineDeps } from "./offline-deps.ts";

const never = async () => {
  throw new Error("not used");
};
let app: FastifyInstance;
const registered = new Set<string>();

beforeAll(async () => {
  app = await buildApp({ version: "test", probes: { database: never, redis: never }, deps: offlineDeps(), docs: true, onRoute: (r) => registered.add(r) });
  await app.ready();
});
afterAll(async () => {
  await app.close();
  await app.deps.db.$disconnect();
  app.deps.redis.disconnect();
});

const documentedOps = () => {
  const spec = app.swagger() as { paths: Record<string, Record<string, unknown>> };
  const ops = new Set<string>();
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const m of Object.keys(methods)) ops.add(`${m.toUpperCase()} ${path.replace(/\{(\w+)\}/g, ":$1")}`);
  }
  return ops;
};

describe("OpenAPI", () => {
  it("is a valid OpenAPI 3.1 document", async () => {
    const spec = app.swagger() as { openapi: string };
    expect(spec.openapi).toBe("3.1.0");
    await expect(SwaggerParser.validate(structuredClone(spec) as never)).resolves.toBeTruthy();
  });

  it("documents exactly the implemented routes", () => {
    const implemented = [...registered].filter((r) => !r.startsWith("HEAD ") && !r.startsWith("OPTIONS ") && !/ \/docs(\/|$)/.test(r));
    expect(implemented.length).toBeGreaterThan(35);
    expect([...documentedOps()].sort()).toEqual([...new Set(implemented)].sort());
  });

  it("every operation declares its error responses and a tag", () => {
    const spec = app.swagger() as unknown as { paths: Record<string, Record<string, { tags?: string[]; responses: Record<string, unknown> }>> };
    for (const [path, methods] of Object.entries(spec.paths)) {
      for (const [m, op] of Object.entries(methods)) {
        expect(op.tags?.length, `${m} ${path} tag`).toBeGreaterThan(0);
        // Operations that need a portal session declare the X-NMH-Portal header; they must document 401.
        const needsSession = ((op as { parameters?: { in: string; name: string }[] }).parameters ?? []).some((p) => p.in === "header" && p.name === "x-nmh-portal");
        if (needsSession) {
          expect(Object.keys(op.responses), `${m} ${path} responses`).toEqual(expect.arrayContaining(["401"]));
        }
      }
    }
  });

  it("with COOKIE_DOMAIN (production SSO) the dev code-exchange routes do not exist", async () => {
    const deps = offlineDeps();
    deps.config = { ...deps.config, cookieDomain: ".narayana.example" };
    const prod = await buildApp({ version: "test", probes: { database: never, redis: never }, deps });
    await prod.ready();
    expect(prod.hasRoute({ method: "POST", url: "/v1/auth/exchange" })).toBe(false);
    expect(prod.hasRoute({ method: "POST", url: "/v1/auth/switch-portal" })).toBe(false);
    expect(prod.hasRoute({ method: "POST", url: "/v1/auth/sso" })).toBe(true);
    await prod.close();
    await deps.db.$disconnect();
    deps.redis.disconnect();
  });

  it("has no write route on the audit log (append-only)", () => {
    for (const method of ["PUT", "PATCH", "DELETE", "POST"]) {
      expect(app.hasRoute({ method: method as never, url: "/v1/admin/audit/:id" })).toBe(false);
      expect(app.hasRoute({ method: method as never, url: "/v1/admin/audit" })).toBe(false);
    }
  });
});
