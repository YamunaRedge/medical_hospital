import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  AdminSetting,
  AdminSettingList,
  AdminUser,
  AdminUserPage,
  AdminUserQuery,
  AuditPage,
  AuditQuery,
  CreateStaffUser,
  DeadLetterPage,
  DeadLetterQuery,
  ErrorResponse,
  FeatureFlagInfo,
  FeatureFlagList,
  FlagKeyParam,
  IdParam,
  JobStatus,
  MessagePage,
  MessageQuery,
  Ok,
  PutFlag,
  PutSetting,
  PutTemplate,
  RoleList,
  SetUserRoles,
  SettingKeyParam,
  TemplateInfo,
  TemplateList,
  TemplateParams,
  UpdateUser,
} from "@nmh/contracts";
import { requireAuth, requirePermission, requireSignedIn } from "../plugins/auth.ts";
import * as admin from "../services/admin.ts";

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse } as const;
const headers = z.object({ "x-nmh-portal": z.string() }).passthrough();

/** /v1/admin: every route needs a signed-in user holding the listed permission. */
export const adminRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const tags = ["admin"];

  app.get("/badges", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "Admin sidebar counts of items needing action (only sections the user may open)", headers, response: { 200: z.record(z.string(), z.number().int()), ...errors } },
    handler: async (req) => admin.badges(deps, requireAuth(req)),
  });
  app.get("/users", {
    preHandler: requirePermission("user.read"),
    schema: { tags, summary: "List accounts", headers, querystring: AdminUserQuery, response: { 200: AdminUserPage, ...errors } },
    handler: async (req) => admin.listUsers(deps, req.query),
  });
  app.get("/users/:id", {
    preHandler: requirePermission("user.read"),
    schema: { tags, summary: "One account", headers, params: IdParam, response: { 200: AdminUser, ...errors } },
    handler: async (req) => admin.getUser(deps, req.params.id),
  });
  app.post("/users", {
    preHandler: requirePermission("user.manage"),
    schema: { tags, summary: "Create a staff account", headers, body: CreateStaffUser, response: { 201: AdminUser, ...errors } },
    handler: async (req, reply) => reply.status(201).send(await admin.createStaffUser(deps, req, requireAuth(req), req.body)),
  });
  app.patch("/users/:id", {
    preHandler: requirePermission("user.manage"),
    schema: { tags, summary: "Rename, disable/enable or unlock an account", headers, params: IdParam, body: UpdateUser, response: { 200: AdminUser, ...errors } },
    handler: async (req) => admin.updateUser(deps, req, requireAuth(req), req.params.id, req.body),
  });
  app.put("/users/:id/roles", {
    preHandler: requirePermission("role.assign"),
    schema: { tags, summary: "Replace an account's roles", headers, params: IdParam, body: SetUserRoles, response: { 200: AdminUser, ...errors } },
    handler: async (req) => admin.setUserRoles(deps, req, requireAuth(req), req.params.id, req.body.roles),
  });
  app.get("/roles", {
    preHandler: requirePermission("user.read"),
    schema: { tags, summary: "Roles and their permissions", headers, response: { 200: RoleList, ...errors } },
    handler: async () => admin.listRoles(deps),
  });

  app.get("/audit", {
    preHandler: requirePermission("audit.read"),
    schema: {
      tags,
      summary: "Search the audit log (read-only)",
      description: "The audit log is append-only. There is no route to change or delete entries, and the API's database role cannot do it either.",
      headers,
      querystring: AuditQuery,
      response: { 200: AuditPage, ...errors },
    },
    handler: async (req) => admin.queryAudit(deps, req.query),
  });
  app.get("/audit/export", {
    preHandler: requirePermission("audit.export"),
    schema: {
      tags,
      summary: "Export the audit log as CSV (super_admin)",
      headers,
      querystring: AuditQuery.omit({ cursor: true, limit: true }),
      response: { 200: z.string().describe("text/csv"), ...errors },
    },
    handler: async (req, reply) => {
      const csv = await admin.exportAudit(deps, req, req.query);
      return reply.header("content-type", "text/csv; charset=utf-8").header("content-disposition", 'attachment; filename="audit.csv"').send(csv);
    },
  });

  app.get("/settings", {
    preHandler: requirePermission("setting.read"),
    schema: { tags, summary: "All settings (secret values hidden)", headers, response: { 200: AdminSettingList, ...errors } },
    handler: async () => admin.listSettings(deps),
  });
  app.put("/settings/:key", {
    preHandler: requirePermission("setting.edit"),
    schema: { tags, summary: "Create or change a setting", headers, params: SettingKeyParam, body: PutSetting, response: { 200: AdminSetting, ...errors } },
    handler: async (req) => admin.putSetting(deps, req, requireAuth(req), req.params.key, req.body),
  });
  app.get("/flags", {
    preHandler: requirePermission("setting.read"),
    schema: { tags, summary: "Feature flags", headers, response: { 200: FeatureFlagList, ...errors } },
    handler: async () => admin.listFlags(deps),
  });
  app.put("/flags/:key", {
    preHandler: requirePermission("flag.edit"),
    schema: { tags, summary: "Turn a feature flag on or off", headers, params: FlagKeyParam, body: PutFlag, response: { 200: FeatureFlagInfo, ...errors } },
    handler: async (req) => admin.putFlag(deps, req, requireAuth(req), req.params.key, req.body),
  });

  app.get("/notifications/templates", {
    preHandler: requirePermission("notification.template.read"),
    schema: { tags, summary: "Active message templates", headers, response: { 200: TemplateList, ...errors } },
    handler: async () => admin.listTemplates(deps),
  });
  app.put("/notifications/templates/:key/:channel", {
    preHandler: requirePermission("notification.template.edit"),
    schema: { tags, summary: "New version of a template (same placeholders)", headers, params: TemplateParams, body: PutTemplate, response: { 200: TemplateInfo, ...errors } },
    handler: async (req) => admin.putTemplate(deps, req, req.params.key, req.params.channel, req.body),
  });
  app.get("/notifications/messages", {
    preHandler: requirePermission("notification.log.read"),
    schema: { tags, summary: "Sent and queued messages (recipients masked)", headers, querystring: MessageQuery, response: { 200: MessagePage, ...errors } },
    handler: async (req) => admin.listMessages(deps, req.query),
  });

  app.get("/dead-letters", {
    preHandler: requirePermission("deadletter.read"),
    schema: { tags, summary: "Failed jobs and events", headers, querystring: DeadLetterQuery, response: { 200: DeadLetterPage, ...errors } },
    handler: async (req) => admin.listDeadLetters(deps, req.query),
  });
  app.post("/dead-letters/:id/retry", {
    preHandler: requirePermission("deadletter.manage"),
    schema: { tags, summary: "Run a failed job or event again", headers, params: IdParam, response: { 200: Ok, ...errors } },
    handler: async (req) => admin.resolveDeadLetter(deps, req, requireAuth(req), req.params.id, "retry", (d) => deps.jobs.retryDeadLetter(d)),
  });
  app.post("/dead-letters/:id/resolve", {
    preHandler: requirePermission("deadletter.manage"),
    schema: { tags, summary: "Mark a failed job or event as handled", headers, params: IdParam, response: { 200: Ok, ...errors } },
    handler: async (req) => admin.resolveDeadLetter(deps, req, requireAuth(req), req.params.id, "resolve"),
  });
  app.get("/jobs", {
    preHandler: requirePermission("job.read"),
    schema: { tags, summary: "Outbox backlog, queue counts, open dead letters", headers, response: { 200: JobStatus, ...errors } },
    handler: async () => deps.jobs.status(),
  });
};
