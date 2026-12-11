/** /v1/visits, /v1/lab, /v1/pharmacy */
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  AdjustStock,
  AnyList,
  AnyRecord,
  AttachReport,
  CollectOrder,
  CollectSample,
  CompleteVisit,
  ConsultationNoteInput,
  EnterResults,
  ErrorResponse,
  IdParam,
  LabListQuery,
  MedicineInput,
  MedicineUpdate,
  PageQuery,
  PharmacyListQuery,
  ReceiveStock,
  SubstituteItem,
  SubstitutionInput,
  VerifyRx,
  VisitListQuery,
  WalkInVisit,
} from "@nmh/contracts";
import { requireAuth, requirePermission, requireSignedIn } from "../plugins/auth.ts";

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse } as const;
const headers = z.object({ "x-nmh-portal": z.string() }).passthrough();

export const visitRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.clinical;
  const tags = ["visits"];
  app.post("/walk-in", { preHandler: requirePermission("appointment.checkin"), schema: { tags, summary: "Walk-in visit: visit + queue token + bill", headers, body: WalkInVisit, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.walkIn(req, req.body)) });
  app.get("", { preHandler: requirePermission("visit.read"), schema: { tags, summary: "Visits (a doctor sees their own)", headers, querystring: VisitListQuery, response: { 200: AnyList, ...errors } }, handler: async (req) => s.list(requireAuth(req), req.query) });
  app.get("/:id", { preHandler: requirePermission("visit.read"), schema: { tags, summary: "One visit with its decrypted notes (reading is audit-logged)", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.get(req, requireAuth(req), req.params.id) });
  app.post("/:id/notes", { preHandler: requirePermission("visit.write"), schema: { tags, summary: "Add a consultation note (encrypted at rest)", headers, params: IdParam, body: ConsultationNoteInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.addNote(req, requireAuth(req), req.params.id, req.body.body)) });
  app.post("/:id/complete", {
    preHandler: requirePermission("visit.write"),
    schema: { tags, summary: "Complete the visit: lab and medicine orders, prescription, bill lines, follow-up", headers, params: IdParam, body: CompleteVisit, response: { 200: AnyRecord, ...errors } },
    handler: async (req) => s.complete(req, requireAuth(req), req.params.id, req.body),
  });
};

export const labRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.lab;
  const tags = ["lab"];
  app.get("/orders", { preHandler: requirePermission("labreport.read"), schema: { tags, summary: "Lab work list", headers, querystring: LabListQuery, response: { 200: AnyList, ...errors } }, handler: async (req) => s.list(req.query) });
  app.get("/orders/:id", { preHandler: requirePermission("labreport.read"), schema: { tags, summary: "One lab order with results", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.get(req, requireAuth(req), req.params.id) });
  app.post("/orders/:id/samples", { preHandler: requirePermission("lab.sample.collect"), schema: { tags, summary: "Collect a sample (barcode)", headers, params: IdParam, body: CollectSample, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.collectSample(req, requireAuth(req), req.params.id, req.body)) });
  app.post("/orders/:id/results", { preHandler: requirePermission("lab.result.enter"), schema: { tags, summary: "Enter structured results (encrypted at rest)", headers, params: IdParam, body: EnterResults, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.enterResults(req, requireAuth(req), req.params.id, req.body.items) });
  app.post("/orders/:id/report", { preHandler: requirePermission("lab.result.enter"), schema: { tags, summary: "Attach the uploaded report PDF (it is encrypted at rest)", headers, params: IdParam, body: AttachReport, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.attachReport(req, requireAuth(req), req.params.id, req.body.fileId)) });
  app.post("/reports/:id/verify", { preHandler: requirePermission("labreport.verify"), schema: { tags, summary: "Verify the latest report version", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.verify(req, requireAuth(req), req.params.id) });
  app.get("/reports/:id/download", {
    preHandler: requireSignedIn,
    schema: { tags, summary: "Signed 5-minute link to the decrypted report (lab and doctors: any; patients: their own, once released)", headers, params: IdParam, response: { 200: AnyRecord, ...errors } },
    handler: async (req) => s.downloadLink(req, requireAuth(req), req.params.id),
  });
  app.post("/reports/:id/release", { preHandler: requirePermission("labreport.release"), schema: { tags, summary: "Release to the patient (WhatsApp: report ready)", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.release(req, requireAuth(req), req.params.id) });
};

export const pharmacyRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.pharmacy;
  const tags = ["pharmacy"];
  const read = requirePermission("pharmacy.order.read");
  const stock = requirePermission("pharmacy.stock.manage");
  app.get("/medicines", { preHandler: read, schema: { tags, summary: "Medicines with stock on hand", headers, querystring: PageQuery.omit({ sort: true }).extend({ q: z.string().trim().min(1).max(80).optional() }), response: { 200: AnyList, ...errors } }, handler: async (req) => s.listMedicines(req.query) });
  app.post("/medicines", { preHandler: stock, schema: { tags, summary: "Add a medicine (also needs price.edit)", headers, body: MedicineInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.createMedicine(req, requireAuth(req), req.body)) });
  app.patch("/medicines/:id", { preHandler: stock, schema: { tags, summary: "Edit a medicine (price changes need price.edit)", headers, params: IdParam, body: MedicineUpdate, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.updateMedicine(req, requireAuth(req), req.params.id, req.body) });
  app.get("/medicines/:id/batches", { preHandler: read, schema: { tags, summary: "Batches (FEFO order)", headers, params: IdParam, response: { 200: AnyList, ...errors } }, handler: async (req) => s.batches(req.params.id) });
  app.get("/medicines/:id/ledger", { preHandler: read, schema: { tags, summary: "Stock ledger (append-only)", headers, params: IdParam, querystring: z.object({ limit: z.coerce.number().int().min(1).max(500).default(100) }), response: { 200: AnyList, ...errors } }, handler: async (req) => s.ledger(req.params.id, req.query.limit) });
  app.get("/medicines/:id/substitutes", { preHandler: read, schema: { tags, summary: "Approved substitutes", headers, params: IdParam, response: { 200: AnyList, ...errors } }, handler: async (req) => s.substitutesOf(req.params.id) });
  app.post("/substitutes", { preHandler: requirePermission("pharmacy.rx.verify"), schema: { tags, summary: "Approve a substitute (same salt and strength)", headers, body: SubstitutionInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.addSubstitution(req, requireAuth(req), req.body)) });
  app.post("/stock/receive", { preHandler: stock, schema: { tags, summary: "Receive stock into a batch", headers, body: ReceiveStock, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.receive(req, requireAuth(req), req.body)) });
  app.post("/stock/adjust", { preHandler: stock, schema: { tags, summary: "Adjust a batch (never below zero)", headers, body: AdjustStock, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.adjust(req, requireAuth(req), req.body) });
  app.get("/reports/low-stock", { preHandler: read, schema: { tags, summary: "At or below the reorder level", headers, response: { 200: AnyList, ...errors } }, handler: async () => s.lowStockReport() });
  app.get("/reports/near-expiry", { preHandler: read, schema: { tags, summary: "Batches expiring within N days", headers, querystring: z.object({ days: z.coerce.number().int().min(1).max(365).default(60) }), response: { 200: AnyList, ...errors } }, handler: async (req) => s.nearExpiryReport(req.query.days) });
  app.get("/orders", { preHandler: read, schema: { tags, summary: "Pharmacy work list", headers, querystring: PharmacyListQuery, response: { 200: AnyList, ...errors } }, handler: async (req) => s.list(req.query) });
  app.get("/orders/:id", { preHandler: read, schema: { tags, summary: "One order", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.get(requireAuth(req), req.params.id) });
  app.post("/orders/:id/verify-rx", { preHandler: requirePermission("pharmacy.rx.verify"), schema: { tags, summary: "Approve or reject the prescription", headers, params: IdParam, body: VerifyRx, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.verifyRx(req, requireAuth(req), req.params.id, req.body) });
  app.post("/orders/:id/substitute", { preHandler: requirePermission("pharmacy.rx.verify"), schema: { tags, summary: "Swap an item for an approved substitute", headers, params: IdParam, body: SubstituteItem, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.substitute(req, req.params.id, req.body) });
  app.post("/orders/:id/ready", { preHandler: requirePermission("pharmacy.dispense"), schema: { tags, summary: "Packed: pick-up code sent to the patient", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.ready(req, req.params.id) });
  app.post("/orders/:id/collect", { preHandler: requirePermission("pharmacy.dispense"), schema: { tags, summary: "Handed over against the pick-up code (stock is decremented)", headers, params: IdParam, body: CollectOrder, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.collect(req, requireAuth(req), req.params.id, req.body.pickupCode) });
};
