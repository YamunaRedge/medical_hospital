import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import { CreateUpload, DownloadUrl, ErrorResponse, FileInfo, IdParam, PublicSettings, UploadTicket } from "@nmh/contracts";
import { requireAuth, requireSignedIn } from "../plugins/auth.ts";
import { publicSettings } from "../services/admin.ts";
import * as files from "../services/files.ts";

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 413: ErrorResponse, 415: ErrorResponse } as const;
const headers = z.object({ "x-nmh-portal": z.string() }).passthrough();

export const fileRoutes: FastifyPluginAsyncZod = async (app) => {
  const deps = app.deps;
  const tags = ["files"];

  app.post("/uploads", {
    preHandler: requireSignedIn,
    schema: {
      tags,
      summary: "Start an upload: returns a presigned POST to storage",
      description: "Send a multipart/form-data POST to `url` with every entry of `fields`, then the file as the `file` field. Then call /v1/files/{id}/complete.",
      headers,
      body: CreateUpload,
      response: { 201: UploadTicket, ...errors },
    },
    handler: async (req, reply) => reply.status(201).send(await files.createUpload(deps, req, requireAuth(req), req.body)),
  });
  app.post("/:id/complete", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "Verify the uploaded file (size, type sniffing, hash, virus hook)", headers, params: IdParam, response: { 200: FileInfo, ...errors } },
    handler: async (req) => files.completeUpload(deps, req, requireAuth(req), req.params.id),
  });
  app.get("/:id", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "File details (owner, or staff with read permission for this kind)", headers, params: IdParam, response: { 200: FileInfo, ...errors } },
    handler: async (req) => files.getFile(deps, req, requireAuth(req), req.params.id),
  });
  app.get("/:id/content", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    schema: {
      tags,
      summary: "Serve an encrypted file (lab report) through its signed, short-lived link",
      description: "The link comes from /v1/lab/reports/{id}/download or /v1/files/{id}/download. It is bound to the file, the account and an expiry (5 minutes).",
      params: IdParam,
      querystring: z.object({ u: z.string().min(1).max(64), exp: z.coerce.number().int().positive(), sig: z.string().regex(/^[0-9a-f]{64}$/) }),
      response: { 200: z.any().describe("the file"), 404: ErrorResponse },
    },
    handler: async (req, reply) => {
      const f = await files.openSignedContent(deps, req, req.params.id, req.query);
      return reply.header("content-type", f.mime).header("content-disposition", `attachment; filename="${f.filename}"`).header("cache-control", "no-store").send(f.body);
    },
  });
  app.get("/:id/download", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "Short-lived signed download URL", headers, params: IdParam, response: { 200: DownloadUrl, ...errors } },
    handler: async (req) => files.downloadUrl(deps, req, requireAuth(req), req.params.id),
  });
};

export const publicRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/settings", {
    schema: { tags: ["public"], summary: "Settings marked public (phones, timings, ...)", response: { 200: PublicSettings } },
    handler: async () => publicSettings(app.deps),
  });
};
