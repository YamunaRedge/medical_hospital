import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createApiClient } from "./index.ts";

describe("generated SDK", () => {
  it("schema.d.ts was generated from openapi.json (contains every path)", () => {
    const spec = JSON.parse(readFileSync(fileURLToPath(new URL("../openapi.json", import.meta.url)), "utf8")) as { paths: Record<string, unknown> };
    const dts = readFileSync(fileURLToPath(new URL("./schema.d.ts", import.meta.url)), "utf8");
    expect(Object.keys(spec.paths).length).toBeGreaterThan(0);
    for (const p of Object.keys(spec.paths)) expect(dts).toContain(`"${p}"`);
  });

  it("sends typed requests with credentials and the request id", async () => {
    const seen: Request[] = [];
    const api = createApiClient({
      baseUrl: "http://api.test",
      requestId: "trace-123456",
      fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
        const req = input instanceof Request ? input : new Request(input, init);
        seen.push(req);
        return new Response(JSON.stringify({ status: "ok", service: "nmh-api", version: "0.1.0", uptimeSeconds: 1, time: new Date().toISOString() }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      },
    });
    const { data, error } = await api.GET("/healthz");
    expect(error).toBeUndefined();
    expect(data?.status).toBe("ok");
    expect(seen[0]?.url).toBe("http://api.test/healthz");
    expect(seen[0]?.headers.get("x-request-id")).toBe("trace-123456");
    expect(seen[0]?.credentials).toBe("include");
  });
});
