import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  AppointmentListQuery,
  AppointmentOut,
  AppointmentPage,
  BookAppointment,
  BulkResult,
  BulkStatus,
  CallNext,
  Cancel,
  CONSENT_TEXTS,
  ConsentGive,
  ConsentList,
  ConsentNotices,
  ConsentPurpose,
  DeptParam,
  ErrorResponse,
  FamilyLinkInput,
  FamilyList,
  IdParam,
  IssueToken,
  PatientInput,
  PatientOut,
  PatientPage,
  PatientSearchQuery,
  PatientUpdate,
  QueueStatus,
  RefParam,
  Reschedule,
  SlotDay,
  SlotQuery,
  TokenOut,
  TokenPosition,
  WaitlistJoin,
  WaitlistOut,
} from "@nmh/contracts";
import { ApiError } from "../errors.ts";
import { idempotent } from "../lib/idempotency.ts";
import { requireAuth, requirePermission, requireSignedIn } from "../plugins/auth.ts";

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse } as const;
const headers = z.object({ "x-nmh-portal": z.string() }).passthrough();
const bookHeaders = headers.extend({ "idempotency-key": z.string().describe("Required: retrying with the same key never books twice") });

export const appointmentRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.appointments;
  const tags = ["appointments"];

  app.get("/slots", { schema: { tags, summary: "A doctor's slots on one day (public)", querystring: SlotQuery, response: { 200: SlotDay, ...errors } }, handler: async (req) => s.slots(req.query.doctorId, req.query.date) });
  app.post("", {
    preHandler: requireSignedIn,
    schema: {
      tags,
      summary: "Book an appointment (patients for themselves/family; reception for anyone)",
      description: "Exactly one of two simultaneous bookings of a slot succeeds; the other gets 409 slot_unavailable.",
      headers: bookHeaders,
      body: BookAppointment,
      response: { 201: AppointmentOut, ...errors },
    },
    handler: async (req, reply) => {
      const auth = requireAuth(req);
      const r = await idempotent(app.deps, req, "POST /v1/appointments", auth.userId, async () => ({ status: 201, body: await s.book(req, auth, req.body) }));
      return reply.status(r.status as 201).header("idempotent-replay", String(r.replayed)).send(r.body);
    },
  });
  app.get("", { preHandler: requirePermission("appointment.read"), schema: { tags, summary: "Appointments (staff)", headers, querystring: AppointmentListQuery, response: { 200: AppointmentPage, ...errors } }, handler: async (req) => s.list(req.query) });
  app.get("/ref/:ref", { preHandler: requireSignedIn, schema: { tags, summary: "One appointment by reference code (owner or staff)", headers, params: RefParam, response: { 200: AppointmentOut, ...errors } }, handler: async (req) => s.getByRef(requireAuth(req), req.params.ref) });
  app.post("/:id/reschedule", { preHandler: requireSignedIn, schema: { tags, summary: "Move to another slot", headers, params: IdParam, body: Reschedule, response: { 200: AppointmentOut, ...errors } }, handler: async (req) => s.reschedule(req, requireAuth(req), req.params.id, req.body) });
  app.post("/:id/cancel", { preHandler: requireSignedIn, schema: { tags, summary: "Cancel (online until the cancel window)", headers, params: IdParam, body: Cancel, response: { 200: AppointmentOut, ...errors } }, handler: async (req) => s.cancel(req, requireAuth(req), req.params.id, req.body.reason) });
  app.post("/:id/check-in", { preHandler: requirePermission("appointment.checkin"), schema: { tags, summary: "Check in and issue the queue token", headers, params: IdParam, response: { 200: AppointmentOut, ...errors } }, handler: async (req) => s.checkIn(req, req.params.id) });
  app.post("/bulk-status", { preHandler: requirePermission("appointment.cancel"), schema: { tags, summary: "Set no-show / completed / cancelled for many", headers, body: BulkStatus, response: { 200: BulkResult, ...errors } }, handler: async (req) => s.bulkStatus(req, req.body.ids, req.body.status, req.body.reason) });
  app.post("/waitlist", { preHandler: requireSignedIn, schema: { tags, summary: "Join the waitlist for a day", headers, body: WaitlistJoin, response: { 201: WaitlistOut, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.joinWaitlist(req, requireAuth(req), req.body)) });
};

export const queueRoutes: FastifyPluginAsyncZod = async (app) => {
  const q = app.svc.queue;
  const tags = ["queue"];
  const staff = requirePermission("queue.manage");

  app.post("/tokens", { preHandler: staff, schema: { tags, summary: "Issue a token (walk-in)", headers, body: IssueToken, response: { 201: TokenOut, ...errors } }, handler: async (req, reply) => reply.status(201).send(await q.issue(req, req.body)) });
  app.post("/:departmentId/call-next", { preHandler: staff, schema: { tags, summary: "Call the next waiting token", headers, params: DeptParam, body: CallNext, response: { 200: TokenOut, ...errors } }, handler: async (req) => q.callNext(req, req.params.departmentId, req.body) });
  app.post("/tokens/:id/skip", { preHandler: staff, schema: { tags, summary: "Skip (not present)", headers, params: IdParam, response: { 200: TokenOut, ...errors } }, handler: async (req) => q.skip(req, req.params.id) });
  app.post("/tokens/:id/recall", { preHandler: staff, schema: { tags, summary: "Call a skipped token again", headers, params: IdParam, response: { 200: TokenOut, ...errors } }, handler: async (req) => q.recall(req, req.params.id) });
  app.post("/tokens/:id/serve", { preHandler: staff, schema: { tags, summary: "Consultation started", headers, params: IdParam, response: { 200: TokenOut, ...errors } }, handler: async (req) => q.serve(req, req.params.id) });
  app.post("/tokens/:id/complete", { preHandler: staff, schema: { tags, summary: "Consultation finished (feeds the wait estimate)", headers, params: IdParam, response: { 200: TokenOut, ...errors } }, handler: async (req) => q.complete(req, req.params.id) });
  app.get("/tokens/:id", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "My token: people ahead and estimated wait", headers, params: IdParam, response: { 200: TokenPosition, ...errors } },
    handler: async (req) => {
      const auth = requireAuth(req);
      return q.position(auth, req.params.id, () => app.svc.patients.reachable(auth));
    },
  });
  app.get("/:departmentId/status", { schema: { tags, summary: "Now serving, waiting, estimated wait (public, no names)", params: DeptParam, response: { 200: QueueStatus, ...errors } }, handler: async (req) => q.status(req.params.departmentId) });
  app.get("/:departmentId/number/:number", {
    config: { rateLimit: { max: 60, timeWindow: "1 minute" } },
    schema: {
      tags,
      summary: "Look up today's token by its number (public; numbers and counts only, no names)",
      params: DeptParam.extend({ number: z.coerce.number().int().min(1).max(9999) }),
      response: { 200: z.object({ number: z.number().int(), status: z.string(), counter: z.string().nullable(), ahead: z.number().int(), estimatedWaitMinutes: z.number().int(), nowServing: z.array(z.number().int()), updatedAt: z.string() }), ...errors },
    },
    handler: async (req) => q.publicPosition(req.params.departmentId, req.params.number),
  });
};

export const streamRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/queue/:departmentId", {
    config: { rateLimit: false },
    schema: { tags: ["queue"], summary: "Live queue status (Server-Sent Events: event `status`)", params: DeptParam, response: { 200: z.string().describe("text/event-stream") } },
    handler: async (req, reply) => {
      const dept = await app.deps.db.department.findUnique({ where: { id: req.params.departmentId }, select: { id: true } });
      if (!dept) throw new ApiError("not_found", "Department not found");
      await app.svc.hub.attach(req.params.departmentId, reply, await app.svc.queue.status(req.params.departmentId));
      return reply;
    },
  });
};

export const patientRoutes: FastifyPluginAsyncZod = async (app) => {
  const p = app.svc.patients;
  const tags = ["patients"];

  app.post("", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "Register a patient (duplicate detection: same mobile + similar name -> 409 duplicate_suspected with candidates)", headers, body: PatientInput, response: { 201: PatientOut, ...errors } },
    handler: async (req, reply) => reply.status(201).send(await p.register(req, requireAuth(req), req.body)),
  });
  app.get("", { preHandler: requirePermission("patient.read"), schema: { tags, summary: "Search patients (name, UHID, mobile)", headers, querystring: PatientSearchQuery, response: { 200: PatientPage, ...errors } }, handler: async (req) => p.search(req.query) });
  app.get("/:id", { preHandler: requireSignedIn, schema: { tags, summary: "One patient (staff, or the patient/family)", headers, params: IdParam, response: { 200: PatientOut, ...errors } }, handler: async (req) => p.get(requireAuth(req), req.params.id) });
  app.patch("/:id", { preHandler: requireSignedIn, schema: { tags, summary: "Update details", headers, params: IdParam, body: PatientUpdate, response: { 200: PatientOut, ...errors } }, handler: async (req) => p.update(req, requireAuth(req), req.params.id, req.body) });
  app.get("/:id/family", { preHandler: requireSignedIn, schema: { tags, summary: "Family members", headers, params: IdParam, response: { 200: FamilyList, ...errors } }, handler: async (req) => p.family(requireAuth(req), req.params.id) });
  app.post("/:id/family", { preHandler: requireSignedIn, schema: { tags, summary: "Link a family member", headers, params: IdParam, body: FamilyLinkInput, response: { 200: FamilyList, ...errors } }, handler: async (req) => p.link(req, requireAuth(req), req.params.id, req.body.memberPatientId, req.body.relation) });
  app.get("/consent-notices", {
    schema: { tags, summary: "Current consent notice texts (Telugu and English) and their version ids", response: { 200: ConsentNotices } },
    handler: async () => ({ items: Object.entries(CONSENT_TEXTS).flatMap(([purpose, versions]) => Object.entries(versions).map(([textVersion, t]) => ({ purpose: purpose as never, textVersion, te: t.te, en: t.en }))) }),
  });
  app.get("/:id/consents", { preHandler: requireSignedIn, schema: { tags, summary: "Consents (with withdrawn history)", headers, params: IdParam, response: { 200: ConsentList, ...errors } }, handler: async (req) => p.consents(requireAuth(req), req.params.id) });
  app.post("/:id/consents", { preHandler: requireSignedIn, schema: { tags, summary: "Give consent for a purpose (stores the notice version shown)", headers, params: IdParam, body: ConsentGive, response: { 200: ConsentList, ...errors } }, handler: async (req) => p.giveConsent(req, requireAuth(req), req.params.id, req.body) });
  app.post("/:id/consents/:purpose/withdraw", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "Withdraw consent", headers, params: IdParam.extend({ purpose: ConsentPurpose }), response: { 200: ConsentList, ...errors } },
    handler: async (req) => p.withdrawConsent(req, requireAuth(req), req.params.id, req.params.purpose),
  });
};
