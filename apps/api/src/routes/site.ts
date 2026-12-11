/** /v1/public (site reads and public forms), /v1/my/data-requests, /v1/callbacks (staff). */
import type { FastifyReply } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { AnyList, AnyRecord, CallbackInput, CallbackUpdate, CampRegistrationInput, DataRequestInput, ErrorResponse, IdParam, JobApplicationInput, MedicineQuery, PageQuery, SlugOnly } from "@nmh/contracts";
import { requireAuth, requirePermission, requireSignedIn } from "../plugins/auth.ts";

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 429: ErrorResponse } as const;
const headers = z.object({ "x-nmh-portal": z.string() }).passthrough();

function cached<T>(reply: FastifyReply, [value, hit]: [T, boolean]): T {
  reply.header("cache-control", "public, max-age=5");
  reply.header("x-cache", hit ? "hit" : "miss");
  return value;
}
const short = <T>(reply: FastifyReply, value: T): T => {
  reply.header("cache-control", "public, max-age=5");
  return value;
};

export const siteRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.site;
  const tags = ["public"];
  const limit = { rateLimit: { max: app.deps.config.rateLimit.publicFormPerMinute, timeWindow: "1 minute" } };

  app.get("/pages/:key", {
    schema: { tags, summary: "An information page with its text blocks (plain text; Telugu and English)", params: z.object({ key: z.string().regex(/^[a-z0-9_.-]{2,80}$/) }), response: { 200: AnyRecord, 404: ErrorResponse } },
    handler: async (req, reply) => short(reply, await s.page(req.params.key)),
  });
  app.get("/testimonials", { schema: { tags, summary: "Patient stories (only with recorded consent)", response: { 200: AnyList } }, handler: async (_r, reply) => cached(reply, await s.testimonials()) });
  app.get("/accreditations", {
    schema: { tags, summary: "Accreditations the hospital has confirmed (never unconfirmed ones)", querystring: z.object({ site: z.enum(["hospital", "college"]).default("hospital") }), response: { 200: AnyList } },
    handler: async (req, reply) => cached(reply, await s.accreditations(req.query.site)),
  });
  app.get("/camps/:slug", { schema: { tags, summary: "One health camp (with seats taken)", params: SlugOnly, response: { 200: AnyRecord, 404: ErrorResponse } }, handler: async (req, reply) => short(reply, await s.camp(req.params.slug)) });
  app.get("/jobs/:slug", { schema: { tags, summary: "One job opening", params: SlugOnly, response: { 200: AnyRecord, 404: ErrorResponse } }, handler: async (req, reply) => short(reply, await s.job(req.params.slug)) });
  app.get("/medicine-forms", { schema: { tags, summary: "Medicine forms with counts (Pharmacy store categories)", response: { 200: AnyList } }, handler: async (_r, reply) => short(reply, await s.medicineForms()) });
  app.get("/medicines", { schema: { tags, summary: "Medicine catalogue (in stock or not; never quantities)", querystring: MedicineQuery, response: { 200: AnyList, 400: ErrorResponse } }, handler: async (req, reply) => short(reply, await s.medicines(req.query)) });
  app.get("/medicines/:slug", { schema: { tags, summary: "One medicine with its substitutes", params: SlugOnly, response: { 200: AnyRecord, 404: ErrorResponse } }, handler: async (req, reply) => short(reply, await s.medicine(req.params.slug)) });
  app.get("/features", {
    schema: { tags, summary: "Public feature switches (e.g. online pharmacy)", response: { 200: z.object({ onlinePharmacy: z.boolean() }) } },
    handler: async (_r, reply) => {
      reply.header("cache-control", "no-store");
      return s.features();
    },
  });

  app.post("/camps/:slug/registrations", {
    config: limit,
    schema: { tags, summary: "Register for a health camp (public; one registration per mobile)", params: SlugOnly, body: CampRegistrationInput, response: { 201: AnyRecord, ...errors } },
    handler: async (req, reply) => reply.status(201).send(await s.registerCamp(req, req.params.slug, req.body)),
  });
  app.post("/callbacks", {
    config: limit,
    schema: { tags, summary: "Ask to be called back (exact estimate, outstation help, contact, referring doctors)", body: CallbackInput, response: { 201: AnyRecord, ...errors } },
    handler: async (req, reply) => reply.status(201).send(await s.callback(req, req.body)),
  });
  app.post("/jobs/:slug/applications", {
    config: limit,
    preHandler: requireSignedIn,
    schema: { tags, summary: "Apply for a job (mobile proven by the sign-in code; resume uploaded first as purpose=resume)", headers, params: SlugOnly, body: JobApplicationInput, response: { 201: AnyRecord, ...errors } },
    handler: async (req, reply) => reply.status(201).send(await s.applyJob(req, requireAuth(req), req.params.slug, req.body)),
  });
};

export const myDataRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.site;
  const tags = ["patients"];
  app.get("/data-requests", { preHandler: requireSignedIn, schema: { tags, summary: "My data requests (export, correction, deletion)", headers, response: { 200: AnyList, ...errors } }, handler: async (req) => s.myDataRequests(requireAuth(req)) });
  app.post("/data-requests", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "Ask for my data, a correction or deletion (answered within 30 days)", headers, body: DataRequestInput, response: { 201: AnyRecord, ...errors } },
    handler: async (req, reply) => reply.status(201).send(await s.requestData(req, requireAuth(req), req.body)),
  });
};

export const callbackRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.site;
  const tags = ["callbacks"];
  const manage = requirePermission("callback.manage");
  app.get("", { preHandler: manage, schema: { tags, summary: "Callback requests (reception)", headers, querystring: PageQuery.omit({ sort: true }).extend({ status: z.enum(["received", "called", "closed"]).optional() }), response: { 200: AnyList, ...errors } }, handler: async (req) => s.listCallbacks(req.query) });
  app.patch("/:id", { preHandler: manage, schema: { tags, summary: "Mark called or closed", headers, params: IdParam, body: CallbackUpdate, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.updateCallback(req, requireAuth(req), req.params.id, req.body) });
};
