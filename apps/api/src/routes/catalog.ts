import type { preHandlerAsyncHookHandler } from "fastify";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  AdminCatalogItem,
  AdminCatalogPage,
  ErrorResponse,
  IdParam,
  Ok,
  PageQuery,
  PLAIN_TYPES,
  PlainItem,
  PlainList,
  RollbackRequest,
  VERSIONED_TYPES,
  type PermissionKey,
  type PlainType,
  type VersionedType,
} from "@nmh/contracts";
import { requireAuth, requirePermission } from "../plugins/auth.ts";
import { TYPE_DEFS } from "../services/catalog.ts";
import { PLAIN_DEFS } from "../services/plain.ts";

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse } as const;
const headers = z.object({ "x-nmh-portal": z.string() }).passthrough();
const ListQuery = PageQuery.omit({ sort: true }).extend({ status: z.enum(["draft", "published", "archived"]).optional() });

/** Either permission (editors read what they edit; publishers read what they publish). */
function requireAny(...perms: PermissionKey[]): preHandlerAsyncHookHandler {
  const guards = perms.map((p) => requirePermission(p));
  return async function (req, reply) {
    const auth = requireAuth(req);
    if (perms.some((p) => auth.permissions.has(p))) return;
    await guards[0]!.call(this, req, reply); // audits the denial and throws 403
  };
}

/** /v1/admin/catalog/<type>: versioned content (draft -> publish -> rollback) and plain CRUD. */
export const catalogRoutes: FastifyPluginAsyncZod = async (app) => {
  const svc = app.svc;

  for (const type of Object.keys(VERSIONED_TYPES) as VersionedType[]) {
    const def = TYPE_DEFS[type];
    const input = VERSIONED_TYPES[type].input;
    const tags = ["catalog"];
    const base = `/${type}`;
    // Viewers (content.read) see the admin catalogue read-only; every write below needs more.
    const reader = requireAny(def.permission, "content.publish", "content.read");

    app.get(base, { preHandler: reader, schema: { tags, summary: `List ${def.entity} (all statuses, with draft markers)`, headers, querystring: ListQuery, response: { 200: AdminCatalogPage, ...errors } }, handler: async (req) => svc.catalog.list(def, req.query) });
    app.get(`${base}/:id`, { preHandler: reader, schema: { tags, summary: `${def.entity}: live data, open draft and version history`, headers, params: IdParam, response: { 200: AdminCatalogItem, ...errors } }, handler: async (req) => { const p = requireAuth(req).permissions; return svc.catalog.get(def, req.params.id, p.has(def.permission) || p.has("content.publish")); } });
    app.post(base, {
      preHandler: requirePermission(def.permission),
      schema: { tags, summary: `Create a ${def.entity} as a draft (invisible publicly until published)`, headers, body: input as never, response: { 201: AdminCatalogItem, ...errors } },
      handler: async (req, reply) => reply.status(201).send(await svc.catalog.create(def, req, requireAuth(req), req.body as Record<string, unknown>)),
    });
    app.put(`${base}/:id/draft`, {
      preHandler: requirePermission(def.permission),
      schema: { tags, summary: `Save the ${def.entity} draft (full replacement; price changes need price.edit)`, headers, params: IdParam, body: input as never, response: { 200: AdminCatalogItem, ...errors } },
      handler: async (req) => svc.catalog.saveDraft(def, req, requireAuth(req), req.params.id, req.body as Record<string, unknown>),
    });
    app.post(`${base}/:id/publish`, {
      preHandler: requirePermission("content.publish"),
      schema: { tags, summary: `Publish the ${def.entity} draft (public cache updates at once)`, headers, params: IdParam, response: { 200: AdminCatalogItem, ...errors } },
      handler: async (req) => svc.catalog.publish(def, req, requireAuth(req), req.params.id),
    });
    app.post(`${base}/:id/rollback`, {
      preHandler: requirePermission("content.publish"),
      schema: { tags, summary: `Re-publish an earlier ${def.entity} version`, headers, params: IdParam, body: RollbackRequest, response: { 200: AdminCatalogItem, ...errors } },
      handler: async (req) => svc.catalog.rollback(def, req, requireAuth(req), req.params.id, req.body.toVersion),
    });
    app.post(`${base}/:id/archive`, {
      preHandler: requirePermission("content.publish"),
      schema: { tags, summary: `Hide the ${def.entity} publicly`, headers, params: IdParam, response: { 200: AdminCatalogItem, ...errors } },
      handler: async (req) => svc.catalog.archive(def, req, requireAuth(req), req.params.id),
    });
  }

  for (const type of Object.keys(PLAIN_TYPES) as PlainType[]) {
    const def = PLAIN_DEFS[type];
    const input = PLAIN_TYPES[type].input;
    const tags = ["catalog"];
    const base = `/${type}`;
    const Filter = type === "schedules" || type === "leaves" ? z.object({ doctorId: z.string().optional() }) : z.object({});

    app.get(base, {
      preHandler: requireAny(def.permission, "content.publish", "appointment.read", "content.read"),
      schema: { tags, summary: `List ${def.entity}`, headers, querystring: Filter, response: { 200: PlainList, ...errors } },
      handler: async (req) => svc.plain.list(def, (req.query as { doctorId?: string }).doctorId ? { doctorId: (req.query as { doctorId?: string }).doctorId } : {}),
    });
    app.post(base, {
      preHandler: requirePermission(def.permission),
      schema: { tags, summary: `Create ${def.entity}`, headers, body: input as never, response: { 201: PlainItem, ...errors } },
      handler: async (req, reply) => reply.status(201).send(await svc.plain.create(type, req, requireAuth(req), req.body as Record<string, unknown>)),
    });
    app.put(`${base}/:id`, {
      preHandler: requirePermission(def.permission),
      schema: { tags, summary: `Replace ${def.entity}`, headers, params: IdParam, body: input as never, response: { 200: PlainItem, ...errors } },
      handler: async (req) => svc.plain.update(type, req, requireAuth(req), req.params.id, req.body as Record<string, unknown>),
    });
    app.delete(`${base}/:id`, {
      preHandler: requirePermission(def.permission),
      schema: { tags, summary: `Delete ${def.entity}`, headers, params: IdParam, response: { 200: Ok, ...errors } },
      handler: async (req) => svc.plain.remove(type, req, requireAuth(req), req.params.id),
    });
  }

};
