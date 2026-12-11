import type { FastifyReply } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { ErrorResponse, PublicItem, PublicList, SearchQuery, SearchResult } from "@nmh/contracts";
import type { HitType } from "../services/search.ts";

const Slug = z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) });
const slugQ = z.string().regex(/^[a-z0-9-]{1,80}$/).optional();
const nf = { 404: ErrorResponse } as const;

/** Short shared caching: browsers/CDNs may reuse a response for 5 s (the publish SLA). */
function cached<T>(reply: FastifyReply, [value, hit]: [T, boolean]): T {
  reply.header("cache-control", "public, max-age=5");
  reply.header("x-cache", hit ? "hit" : "miss");
  return value;
}

/** /v1/public: published content only, cached, no sign-in needed. */
export const publicCatalogRoutes: FastifyPluginAsyncZod = async (app) => {
  const p = app.svc.public;
  const tags = ["public"];

  app.get("/departments", { schema: { tags, summary: "Departments", response: { 200: PublicList } }, handler: async (_r, reply) => cached(reply, await p.departments()) });
  app.get("/departments/:slug", { schema: { tags, summary: "Department with its doctors, services and FAQs", params: Slug, response: { 200: PublicItem, ...nf } }, handler: async (req, reply) => cached(reply, await p.department(req.params.slug)) });
  app.get("/doctors", { schema: { tags, summary: "Doctors (optionally of one department)", querystring: z.object({ department: slugQ }), response: { 200: PublicList } }, handler: async (req, reply) => cached(reply, await p.doctors(req.query)) });
  app.get("/doctors/:slug", { schema: { tags, summary: "Doctor profile with OPD days and upcoming leave", params: Slug, response: { 200: PublicItem, ...nf } }, handler: async (req, reply) => cached(reply, await p.doctor(req.params.slug)) });
  app.get("/service-categories", { schema: { tags, summary: "Service categories", response: { 200: PublicList } }, handler: async (_r, reply) => cached(reply, await p.serviceCategories()) });
  app.get("/services", { schema: { tags, summary: "Services", querystring: z.object({ category: slugQ, department: slugQ }), response: { 200: PublicList } }, handler: async (req, reply) => cached(reply, await p.services(req.query)) });
  app.get("/services/:slug", { schema: { tags, summary: "Service with doctors and related tests", params: Slug, response: { 200: PublicItem, ...nf } }, handler: async (req, reply) => cached(reply, await p.service(req.params.slug)) });
  app.get("/packages", { schema: { tags, summary: "Health packages", response: { 200: PublicList } }, handler: async (_r, reply) => cached(reply, await p.packages()) });
  app.get("/packages/:slug", { schema: { tags, summary: "Package with its tests", params: Slug, response: { 200: PublicItem, ...nf } }, handler: async (req, reply) => cached(reply, await p.package(req.params.slug)) });
  app.get("/lab-categories", { schema: { tags, summary: "Lab test categories", response: { 200: PublicList } }, handler: async (_r, reply) => cached(reply, await p.labCategories()) });
  app.get("/lab-tests", { schema: { tags, summary: "Lab tests", querystring: z.object({ category: slugQ }), response: { 200: PublicList } }, handler: async (req, reply) => cached(reply, await p.labTests(req.query)) });
  app.get("/lab-tests/:slug", { schema: { tags, summary: "Lab test", params: Slug, response: { 200: PublicItem, ...nf } }, handler: async (req, reply) => cached(reply, await p.labTest(req.params.slug)) });
  app.get("/schemes", { schema: { tags, summary: "Government and insurance schemes", response: { 200: PublicList } }, handler: async (_r, reply) => cached(reply, await p.schemes()) });
  app.get("/insurers", { schema: { tags, summary: "Insurers and TPAs", response: { 200: PublicList } }, handler: async (_r, reply) => cached(reply, await p.insurers()) });
  app.get("/faqs", {
    schema: { tags, summary: "FAQs", querystring: z.object({ scope: z.enum(["general", "department", "doctor", "service", "college"]).optional(), department: slugQ, groupKey: z.string().regex(/^[a-z0-9_.-]{2,60}$/).optional() }), response: { 200: PublicList } },
    handler: async (req, reply) => cached(reply, await p.faqs(req.query)),
  });
  app.get("/banners", { schema: { tags, summary: "Banners active now", querystring: z.object({ placement: z.string().regex(/^[a-z0-9_.-]{2,60}$/).optional() }), response: { 200: PublicList } }, handler: async (req, reply) => cached(reply, await p.banners(req.query)) });
  app.get("/gallery", { schema: { tags, summary: "Gallery", querystring: z.object({ site: z.enum(["hospital", "college"]).optional(), category: z.string().regex(/^[a-z0-9_-]{2,40}$/).optional() }), response: { 200: PublicList } }, handler: async (req, reply) => cached(reply, await p.gallery(req.query)) });
  app.get("/camps", { schema: { tags, summary: "Upcoming health camps", response: { 200: PublicList } }, handler: async (_r, reply) => cached(reply, await p.camps()) });
  app.get("/jobs", { schema: { tags, summary: "Open positions", response: { 200: PublicList } }, handler: async (_r, reply) => cached(reply, await p.jobs()) });
  app.get("/content", {
    schema: { tags, summary: "Content blocks by key", querystring: z.object({ keys: z.string().regex(/^[a-z0-9_.-]{2,80}(,[a-z0-9_.-]{2,80}){0,49}$/) }), response: { 200: PublicList } },
    handler: async (req, reply) => cached(reply, await p.content(req.query.keys.split(","))),
  });
  app.get("/opd/today", { schema: { tags, summary: "Doctors in OPD today (Asia/Kolkata)", querystring: z.object({ department: slugQ }), response: { 200: PublicItem } }, handler: async (req, reply) => cached(reply, await p.opdToday(req.query)) });
  app.get("/preview/:token", {
    schema: { tags, summary: "Preview an unpublished draft (secret link for editors)", params: z.object({ token: z.string().min(20).max(64) }), response: { 200: PublicItem, ...nf } },
    handler: async (req, reply) => {
      reply.header("cache-control", "no-store").header("x-robots-tag", "noindex");
      return app.svc.catalog.preview(req.params.token);
    },
  });

  // Their own limit (see RateLimitConfig.searchPerMinute), so site page renders never skip it.
  const searchLimit = { rateLimit: { max: app.deps.config.rateLimit.searchPerMinute, timeWindow: "1 minute" } };
  app.get("/search", {
    config: searchLimit,
    schema: { tags, summary: "Search departments, doctors, services, tests and FAQs (Telugu or English)", querystring: SearchQuery, response: { 200: SearchResult } },
    handler: async (req, reply) => {
      const r = await app.svc.search.search(req.query.q, req.query.types ? (req.query.types.split(",") as HitType[]) : undefined, req.query.limit);
      reply.header("cache-control", "public, max-age=5").header("x-cache", r.cached ? "hit" : "miss");
      return { q: r.q, hits: r.hits, tookMs: r.tookMs };
    },
  });
  app.get("/search/suggest", {
    config: searchLimit,
    schema: { tags, summary: "Type-ahead suggestions (fast; first 8 hits)", querystring: SearchQuery.pick({ q: true }), response: { 200: SearchResult } },
    handler: async (req, reply) => {
      const r = await app.svc.search.search(req.query.q, undefined, 8);
      reply.header("cache-control", "public, max-age=5").header("x-cache", r.cached ? "hit" : "miss");
      return { q: r.q, hits: r.hits, tookMs: r.tookMs };
    },
  });
};
