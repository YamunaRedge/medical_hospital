import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { ErrorResponse, Liveness, Readiness } from "@nmh/contracts";

export type DependencyProbe = () => Promise<void>;

export interface HealthOptions {
  service: string;
  version: string;
  probes: { database: DependencyProbe; redis: DependencyProbe };
  /** Max time a single probe may take before readiness fails. */
  probeTimeoutMs: number;
}

/** Runs a probe with a timeout. Error text is reduced to a short code so nothing sensitive leaks. */
async function check(probe: DependencyProbe, timeoutMs: number): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const started = performance.now();
  let timer: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      probe(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error("timeout"), { code: "TIMEOUT" })), timeoutMs);
      }),
    ]);
    return { ok: true, latencyMs: Math.round(performance.now() - started) };
  } catch (err) {
    const code = (err as { code?: unknown }).code;
    return {
      ok: false,
      latencyMs: Math.round(performance.now() - started),
      error: typeof code === "string" && /^[A-Z0-9_]{2,40}$/i.test(code) ? code : "UNAVAILABLE",
    };
  } finally {
    clearTimeout(timer);
  }
}

export const healthRoutes: FastifyPluginAsyncZod<HealthOptions> = async (app, opts) => {
  const startedAt = Date.now();

  app.get(
    "/healthz",
    {
      schema: {
        tags: ["health"],
        summary: "Liveness: the process is up (does not check dependencies)",
        response: { 200: Liveness },
      },
    },
    async () => ({
      status: "ok" as const,
      service: opts.service,
      version: opts.version,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      time: new Date().toISOString(),
    }),
  );

  const readiness = async (requestId: string) => {
    const [database, redis] = await Promise.all([
      check(opts.probes.database, opts.probeTimeoutMs),
      check(opts.probes.redis, opts.probeTimeoutMs),
    ]);
    const ready = database.ok && redis.ok;
    return { statusCode: ready ? (200 as const) : (503 as const), body: { status: ready ? ("ready" as const) : ("not_ready" as const), checks: { database, redis }, requestId } };
  };

  for (const url of ["/readyz", "/v1/health"]) {
    app.get(
      url,
      {
        schema: {
          tags: ["health"],
          summary: "Readiness: database and Redis reachable",
          response: { 200: Readiness, 503: Readiness, 500: ErrorResponse },
        },
      },
      async (req, reply) => {
        const r = await readiness(req.id);
        reply.header("cache-control", "no-store");
        return reply.status(r.statusCode).send(r.body);
      },
    );
  }
};
