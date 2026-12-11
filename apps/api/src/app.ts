import { randomUUID } from "node:crypto";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import rateLimit from "@fastify/rate-limit";
import swagger from "@fastify/swagger";
import swaggerUi from "@fastify/swagger-ui";
import { jsonSchemaTransform, serializerCompiler, validatorCompiler, type ZodTypeProvider } from "fastify-type-provider-zod";
import type { Deps } from "./deps.ts";
import { registerErrorHandling } from "./errors.ts";
import { isSiteRead, SITE_TOKEN_HEADER } from "./lib/crypto.ts";
import { authPlugin, PORTAL_HEADER } from "./plugins/auth.ts";
import { adminRoutes } from "./routes/admin.ts";
import { authRoutes } from "./routes/auth.ts";
import { appointmentRoutes, patientRoutes, queueRoutes, streamRoutes } from "./routes/care.ts";
import { catalogRoutes } from "./routes/catalog.ts";
import { labRoutes, pharmacyRoutes, visitRoutes } from "./routes/clinical.ts";
import { alertStreamRoutes, ambulanceRoutes, analyticsRoutes, bloodbankRoutes, collegeRoutes, feedbackRoutes, myRoutes, referralRoutes } from "./routes/desk.ts";
import { billingRoutes, paymentRoutes, storeRoutes } from "./routes/money.ts";
import { fileRoutes, publicRoutes } from "./routes/files.ts";
import { publicCatalogRoutes } from "./routes/public-catalog.ts";
import { callbackRoutes, myDataRoutes, siteRoutes } from "./routes/site.ts";
import { buildServices } from "./services/index.ts";
import { healthRoutes, type DependencyProbe } from "./routes/health.ts";

export interface BuildAppOptions {
  version: string;
  probes: { database: DependencyProbe; redis: DependencyProbe };
  logger?: FastifyServerOptions["logger"];
  /** A pino instance (tests capture logs with it). Takes precedence over `logger`. */
  loggerInstance?: FastifyServerOptions["loggerInstance"];
  probeTimeoutMs?: number;
  /** Serve Swagger UI at /docs. Controlled by API_DOCS_ENABLED (keep off in production). */
  docs?: boolean;
  /** Everything the /v1 routes need. Without it only the health routes exist (unit tests). */
  deps?: Deps;
  /** Behind a reverse proxy: hop count or proxy IPs/CIDRs whose X-Forwarded-For is trusted (rate limits, audit). */
  trustProxy?: false | number | string[];
  /** Receives "METHOD /url" for every registered route (route/spec consistency test). */
  onRoute?: (route: string) => void;
}

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{8,64}$/;

/** Field names whose values must never reach logs (secrets, OTPs, personal data). */
const SENSITIVE_KEYS = [
  "password",
  "currentPassword",
  "newPassword",
  "otp",
  "otpCode",
  "code",
  "totp",
  "token",
  "refreshToken",
  "accessToken",
  "secret",
  "aadhaar",
  "mobile",
  "altMobile",
  "email",
];

/** Request logs contain paths only; query parameters may contain OTPs, mobile numbers or clinical identifiers. */
export const scrubUrl = (url: string) => {
  const question = url.indexOf("?");
  return question >= 0 ? url.slice(0, question) : url;
};
export const LOG_SERIALIZERS = {
  req: (req: { method?: string; url?: string; host?: string; hostname?: string; ip?: string; socket?: { remotePort?: number } }) => ({
    method: req.method,
    url: scrubUrl(req.url ?? ""),
    host: req.host ?? req.hostname,
    remoteAddress: req.ip,
    remotePort: req.socket?.remotePort,
  }),
};

/** pino redact paths: top level plus two levels of nesting for every sensitive key. */
export const LOG_REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  ...SENSITIVE_KEYS.flatMap((k) => [k, `*.${k}`, `*.*.${k}`]),
];

export async function buildApp(opts: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    ...(opts.loggerInstance ? { loggerInstance: opts.loggerInstance } : { logger: opts.logger ?? false }),
    // Honour a well-formed incoming x-request-id (for tracing across apps); otherwise mint one.
    genReqId: (req) => {
      const incoming = req.headers["x-request-id"];
      return typeof incoming === "string" && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
    },
    requestIdHeader: false,
    bodyLimit: 1_048_576,
    // A hop count becomes "trust the first N hops" (proxy-addr semantics); addresses are passed through.
    trustProxy: typeof opts.trustProxy === "number" ? ((hops: number) => (_addr: string, i: number) => i < hops)(opts.trustProxy) : (opts.trustProxy ?? false),
  }).withTypeProvider<ZodTypeProvider>();

  if (opts.onRoute) {
    const report = opts.onRoute;
    app.addHook("onRoute", (r) => {
      for (const m of Array.isArray(r.method) ? r.method : [r.method]) report(`${m} ${r.url}`);
    });
  }

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  // JSON only: text/plain bodies are a "simple" cross-site request (CSRF vector).
  app.removeContentTypeParser("text/plain");

  app.addHook("onSend", async (req, reply) => {
    reply.header("x-request-id", req.id);
    reply.header("x-content-type-options", "nosniff");
    reply.header("referrer-policy", "no-referrer");
    if (!reply.hasHeader("cache-control")) reply.header("cache-control", "no-store");
  });

  registerErrorHandling(app);

  await app.register(swagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "Narayana platform API",
        version: opts.version,
        description:
          "REST API for the Narayana hospital and college sites and staff portals. Generated from Zod contracts.\n\n" +
          "Auth: cookie sessions per portal. Send `X-NMH-Portal: <portal>` with every signed-in request; the browser sends the `nmh_at_<portal>` cookie.",
      },
      servers: [{ url: "/" }],
      tags: [
        { name: "health", description: "Liveness and readiness" },
        { name: "auth", description: "Sign-in, sessions, 2FA, portal switching" },
        { name: "admin", description: "Accounts, roles, audit, settings, templates, jobs" },
        { name: "files", description: "Presigned uploads and downloads" },
        { name: "public", description: "Public read-only data (published content only, cached)" },
        { name: "catalog", description: "Admin catalog: drafts, publish, rollback, plain CRUD" },
        { name: "appointments", description: "Slots, booking, reschedule, cancel, check-in" },
        { name: "queue", description: "OPD tokens and the live queue (SSE)" },
        { name: "patients", description: "Registration, duplicates, family, consents; a patient account's own records (/v1/my)" },
        { name: "visits", description: "Visits, consultation notes (encrypted), completion with orders" },
        { name: "lab", description: "Lab orders, samples, results, reports (encrypted, signed links), verify and release" },
        { name: "pharmacy", description: "Medicines, batches, stock ledger, orders, Rx verification, pick-up codes" },
        { name: "billing", description: "Bills, counter payments, refunds, receipts, claims, cash close, export" },
        { name: "payments", description: "Online payment intents and signed gateway webhooks" },
        { name: "stores", description: "Book Test and Pharmacy stores: cart and checkout" },
        { name: "ambulance", description: "Ambulance requests and dispatch" },
        { name: "referrals", description: "Referring doctors and clinics" },
        { name: "feedback", description: "Feedback (QR) and complaints with SLA" },
        { name: "bloodbank", description: "Blood stock, donors, requests" },
        { name: "college", description: "Courses, intakes, enquiries, applications" },
        { name: "callbacks", description: "Callback requests from the website (reception)" },
      ],
    },
    transform: jsonSchemaTransform,
  });

  if (opts.docs === true) {
    await app.register(swaggerUi, { routePrefix: "/docs" });
  }

  await app.register(healthRoutes, {
    service: "nmh-api",
    version: opts.version,
    probes: opts.probes,
    probeTimeoutMs: opts.probeTimeoutMs ?? 1500,
  });

  const deps = opts.deps;
  if (deps) {
    app.decorate("deps", deps);
    app.decorate("svc", buildServices(deps));
    app.addHook("onClose", async () => {
      await app.svc.hub.close();
      await app.svc.alerts.close();
    });
    await app.register(cookie);
    await app.register(cors, {
      origin: (origin, cb) => cb(null, !origin || deps.config.corsOrigins.includes(origin)),
      credentials: true,
      allowedHeaders: ["content-type", PORTAL_HEADER, "idempotency-key", "x-request-id"],
      exposedHeaders: ["x-request-id", "retry-after"],
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    });
    await app.register(rateLimit, {
      global: true,
      max: deps.config.rateLimit.globalPerMinute,
      timeWindow: "1 minute",
      redis: deps.redis,
      nameSpace: `${deps.config.redisPrefix}rl:`,
      skipOnError: false,
      // Server-side page renders of the public sites all come from the site server's address; with the
      // shared site-read token they are not counted as one visitor (a crawl would otherwise turn pages
      // into errors). Reads only: forms and sign-in keep their per-IP limits whatever they carry.
      // allowList also covers route-level limits, so a route with its own limit (OTP, report links,
      // token lookup...) is never skipped: only routes on the global default are.
      allowList: (req) =>
        req.method === "GET" &&
        (req.routeOptions?.config as { rateLimit?: unknown } | undefined)?.rateLimit === undefined &&
        isSiteRead(req.headers[SITE_TOKEN_HEADER], deps.keys.siteRead),
      // Becomes our standard error body (code rate_limited) through the error handler.
      errorResponseBuilder: (_req, ctx) => Object.assign(new Error("rate limited"), { statusCode: 429, retryAfter: ctx.after }),
    });
    await app.register(authPlugin);
    await app.register(
      async (v1) => {
        await v1.register(authRoutes, { prefix: "/auth" });
        await v1.register(adminRoutes, { prefix: "/admin" });
        await v1.register(fileRoutes, { prefix: "/files" });
        await v1.register(publicRoutes, { prefix: "/public" });
        await v1.register(publicCatalogRoutes, { prefix: "/public" });
        await v1.register(siteRoutes, { prefix: "/public" });
        await v1.register(catalogRoutes, { prefix: "/admin/catalog" });
        await v1.register(appointmentRoutes, { prefix: "/appointments" });
        await v1.register(queueRoutes, { prefix: "/queue" });
        await v1.register(streamRoutes, { prefix: "/stream" });
        await v1.register(patientRoutes, { prefix: "/patients" });
        await v1.register(visitRoutes, { prefix: "/visits" });
        await v1.register(labRoutes, { prefix: "/lab" });
        await v1.register(pharmacyRoutes, { prefix: "/pharmacy" });
        await v1.register(billingRoutes, { prefix: "/billing" });
        await v1.register(paymentRoutes, { prefix: "/payments" });
        await v1.register(storeRoutes, { prefix: "/stores" });
        await v1.register(ambulanceRoutes, { prefix: "/ambulance" });
        await v1.register(referralRoutes, { prefix: "/referrals" });
        await v1.register(feedbackRoutes, { prefix: "/feedback" });
        await v1.register(bloodbankRoutes, { prefix: "/bloodbank" });
        await v1.register(collegeRoutes, { prefix: "/college" });
        await v1.register(myRoutes, { prefix: "/my" });
        await v1.register(myDataRoutes, { prefix: "/my" });
        await v1.register(callbackRoutes, { prefix: "/callbacks" });
        await v1.register(analyticsRoutes, { prefix: "/admin" });
        await v1.register(alertStreamRoutes, { prefix: "/stream" });
      },
      { prefix: "/v1" },
    );
  }

  return app;
}
