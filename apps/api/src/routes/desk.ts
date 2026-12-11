/** /v1/ambulance, /v1/referrals, /v1/feedback, /v1/bloodbank, /v1/college, /v1/my, /v1/admin/analytics, alert streams */
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";
import {
  AdmissionsUpdate,
  AmbulanceRequestInput,
  AmbulanceUpdate,
  AnalyticsQuery,
  AnyList,
  AnyRecord,
  ApplicationInput,
  BloodGroup,
  BloodRequestInput,
  BloodRequestUpdate,
  BloodStockUpdate,
  ComplaintUpdate,
  CourseInput,
  DonorInput,
  EnquiryInput,
  ErrorResponse,
  ExportQuery,
  FeedbackInput,
  IdParam,
  IndianMobile,
  IntakeInput,
  PageQuery,
  ReferralInput,
  ReferralUpdate,
} from "@nmh/contracts";
import { analyticsReport } from "../events/analytics.ts";
import { ApiError } from "../errors.ts";
import { denied, requireAuth, requirePermission, requireSignedIn } from "../plugins/auth.ts";
import { ALERT_CHANNELS, type AlertChannel } from "../services/alerts.ts";

const errors = { 400: ErrorResponse, 401: ErrorResponse, 403: ErrorResponse, 404: ErrorResponse, 409: ErrorResponse, 429: ErrorResponse } as const;
const headers = z.object({ "x-nmh-portal": z.string() }).passthrough();
const Page = PageQuery.omit({ sort: true });

export const ambulanceRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.frontdesk;
  const tags = ["ambulance"];
  const limit = { rateLimit: { max: app.deps.config.rateLimit.publicFormPerMinute, timeWindow: "1 minute" } };
  app.post("/requests", { config: limit, schema: { tags, summary: "Request an ambulance (public; reception is alerted, duty phone gets an SMS)", body: AmbulanceRequestInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.requestAmbulance(req, req.body)) });
  app.post("/requests/status", { config: limit, schema: { tags, summary: "Status of my request (reference code + the mobile it was made from)", body: z.object({ refCode: z.string().regex(/^AMB[A-Z0-9]{6}$/), mobile: IndianMobile }).strict(), response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.ambulanceStatus(req.body.refCode, req.body.mobile) });
  app.get("/requests", { preHandler: requirePermission("ambulance.manage"), schema: { tags, summary: "Requests (reception)", headers, querystring: Page, response: { 200: AnyList, ...errors } }, handler: async (req) => s.listAmbulance(req.query) });
  app.patch("/requests/:id", { preHandler: requirePermission("ambulance.manage"), schema: { tags, summary: "Dispatch / arrived / completed / cancelled (the requester gets an SMS)", headers, params: IdParam, body: AmbulanceUpdate, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.updateAmbulance(req, req.params.id, req.body) });
  app.get("/fleet", { preHandler: requirePermission("ambulance.manage"), schema: { tags, summary: "Vehicles and drivers", headers, response: { 200: AnyRecord, ...errors } }, handler: async () => s.fleet() });
};

export const referralRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.frontdesk;
  const tags = ["referrals"];
  app.post("", { preHandler: requirePermission("referral.create"), schema: { tags, summary: "Refer a patient (pre-registered for reception)", headers, body: ReferralInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.refer(req, requireAuth(req), req.body)) });
  app.get("/mine", { preHandler: requirePermission("referral.read.own"), schema: { tags, summary: "My referrals (status only with the patient's consent)", headers, response: { 200: AnyList, ...errors } }, handler: async (req) => s.myReferrals(requireAuth(req)) });
  app.get("", { preHandler: requirePermission("referral.read"), schema: { tags, summary: "All referrals (reception)", headers, querystring: Page, response: { 200: AnyList, ...errors } }, handler: async (req) => s.listReferrals(req.query) });
  app.patch("/:id", { preHandler: requirePermission("referral.manage"), schema: { tags, summary: "Accept / register / seen / close", headers, params: IdParam, body: ReferralUpdate, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.updateReferral(req, req.params.id, req.body) });
};

export const feedbackRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.frontdesk;
  const tags = ["feedback"];
  const limit = { rateLimit: { max: app.deps.config.rateLimit.publicFormPerMinute, timeWindow: "1 minute" } };
  app.post("", { config: limit, schema: { tags, summary: "Give feedback (public, QR). 1-2 stars open a complaint with a 48 h SLA", body: FeedbackInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.feedback(req, req.body)) });
  app.get("/report", { preHandler: requirePermission("feedback.read"), schema: { tags, summary: "By department: count, average, low scores", headers, querystring: ExportQuery, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.feedbackReport(req.query) });
  app.get("/complaints", { preHandler: requirePermission("complaint.manage"), schema: { tags, summary: "Complaints with SLA", headers, querystring: Page, response: { 200: AnyList, ...errors } }, handler: async (req) => s.complaints(req.query) });
  app.patch("/complaints/:id", { preHandler: requirePermission("complaint.manage"), schema: { tags, summary: "Work a complaint", headers, params: IdParam, body: ComplaintUpdate, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.updateComplaint(req, req.params.id, req.body) });
};

export const bloodbankRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.frontdesk;
  const tags = ["bloodbank"];
  const limit = { rateLimit: { max: app.deps.config.rateLimit.publicFormPerMinute, timeWindow: "1 minute" } };
  const manage = requirePermission("bloodbank.manage");
  app.get("/stock", { schema: { tags, summary: "Units per blood group (public)", response: { 200: AnyList } }, handler: async () => s.bloodStock() });
  app.put("/stock", { preHandler: manage, schema: { tags, summary: "Set units for a group", headers, body: BloodStockUpdate, response: { 200: AnyList, ...errors } }, handler: async (req) => s.setBloodStock(req, requireAuth(req), req.body) });
  app.post("/donors", { config: limit, schema: { tags, summary: "Register as a donor (public)", body: DonorInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.registerDonor(req, req.body)) });
  app.get("/donors", { preHandler: manage, schema: { tags, summary: "Donors who agreed to be contacted", headers, querystring: z.object({ group: BloodGroup.optional(), town: z.string().trim().min(1).max(80).optional() }), response: { 200: AnyList, ...errors } }, handler: async (req) => s.donors(req.query) });
  app.post("/requests", { config: limit, schema: { tags, summary: "Request blood (public)", body: BloodRequestInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.bloodRequest(req, req.body)) });
  app.get("/requests", { preHandler: manage, schema: { tags, summary: "Blood requests", headers, response: { 200: AnyList, ...errors } }, handler: async () => s.bloodRequests() });
  app.patch("/requests/:id", { preHandler: manage, schema: { tags, summary: "Update a blood request", headers, params: IdParam, body: BloodRequestUpdate, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.updateBloodRequest(req, req.params.id, req.body.status) });
};

export const collegeRoutes: FastifyPluginAsyncZod = async (app) => {
  const s = app.svc.college;
  const tags = ["college"];
  const limit = { rateLimit: { max: app.deps.config.rateLimit.publicFormPerMinute, timeWindow: "1 minute" } };
  const manage = requirePermission("college.admissions.manage");
  app.get("/courses", { schema: { tags, summary: "Published courses with intakes and fees (public)", response: { 200: AnyList } }, handler: async () => s.publicCourses() });
  app.get("/courses/:slug", { schema: { tags, summary: "One course (public)", params: z.object({ slug: z.string().regex(/^[a-z0-9-]{1,80}$/) }), response: { 200: AnyRecord, 404: ErrorResponse } }, handler: async (req) => s.publicCourse(req.params.slug) });
  app.post("/enquiries", { config: limit, schema: { tags, summary: "Admissions enquiry (public)", body: EnquiryInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.enquire(req, req.body)) });
  app.post("/applications", {
    config: limit,
    schema: { tags, summary: "Apply (public; documents need a signed-in uploader)", headers: z.object({ "x-nmh-portal": z.string().optional() }).passthrough(), body: ApplicationInput, response: { 201: AnyRecord, ...errors } },
    handler: async (req, reply) => reply.status(201).send(await s.apply(req, req.auth, req.body)),
  });
  app.get("/admin/courses", { preHandler: manage, schema: { tags, summary: "All courses (admin)", headers, response: { 200: AnyList, ...errors } }, handler: async () => s.listCourses() });
  app.post("/admin/courses", { preHandler: manage, schema: { tags, summary: "Add a course", headers, body: CourseInput, response: { 201: AnyRecord, ...errors } }, handler: async (req, reply) => reply.status(201).send(await s.upsertCourse(req, null, req.body)) });
  app.put("/admin/courses/:id", { preHandler: manage, schema: { tags, summary: "Edit a course", headers, params: IdParam, body: CourseInput, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.upsertCourse(req, req.params.id, req.body) });
  app.put("/admin/intakes", { preHandler: manage, schema: { tags, summary: "Seats and fees for a year and quota (fees need price.edit)", headers, body: IntakeInput, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.addIntake(req, requireAuth(req), req.body) });
  app.get("/admin/inbox", { preHandler: manage, schema: { tags, summary: "Admissions inbox: enquiries and applications", headers, querystring: Page, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.inbox(req.query) });
  app.patch("/admin/enquiries/:id", { preHandler: manage, schema: { tags, summary: "Enquiry status", headers, params: IdParam, body: AdmissionsUpdate, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.updateEnquiry(req, req.params.id, req.body.status) });
  app.patch("/admin/applications/:id", { preHandler: manage, schema: { tags, summary: "Application status", headers, params: IdParam, body: AdmissionsUpdate, response: { 200: AnyRecord, ...errors } }, handler: async (req) => s.updateApplication(req, req.params.id, req.body.status) });
};

/** The signed-in patient account's own records (self and linked family). */
export const myRoutes: FastifyPluginAsyncZod = async (app) => {
  const tags = ["patients"];
  const reach = async (req: Parameters<typeof requireAuth>[0]) => {
    const auth = requireAuth(req);
    if (!auth.roles.includes("patient")) throw new ApiError("forbidden", "Patient accounts only");
    return auth;
  };
  app.get("/visits", { preHandler: requireSignedIn, schema: { tags, summary: "My visits", headers, response: { 200: AnyList, ...errors } }, handler: async (req) => app.svc.clinical.mine(await app.svc.patients.reachable(await reach(req))) });
  app.get("/lab-orders", { preHandler: requireSignedIn, schema: { tags, summary: "My lab orders (results after release)", headers, response: { 200: AnyList, ...errors } }, handler: async (req) => app.svc.lab.mine(await reach(req)) });
  app.get("/lab-orders/:id", { preHandler: requireSignedIn, schema: { tags, summary: "One of my lab orders", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => app.svc.lab.get(req, await reach(req), req.params.id) });
  app.get("/pharmacy-orders", { preHandler: requireSignedIn, schema: { tags, summary: "My pharmacy orders (with pick-up codes)", headers, response: { 200: AnyList, ...errors } }, handler: async (req) => app.svc.pharmacy.mine(await reach(req)) });
  app.get("/pharmacy-orders/:id", { preHandler: requireSignedIn, schema: { tags, summary: "One of my pharmacy orders", headers, params: IdParam, response: { 200: AnyRecord, ...errors } }, handler: async (req) => app.svc.pharmacy.get(await reach(req), req.params.id) });
  app.get("/bills", { preHandler: requireSignedIn, schema: { tags, summary: "My bills", headers, response: { 200: AnyList, ...errors } }, handler: async (req) => app.svc.billing.mine(await reach(req)) });
};

export const analyticsRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/analytics", {
    preHandler: requirePermission("analytics.read"),
    schema: { tags: ["admin"], summary: "Daily rollups (footfall, bookings by source, revenue, no-show rate, ...)", headers, querystring: AnalyticsQuery, response: { 200: AnyList, ...errors } },
    handler: async (req) => analyticsReport(app.deps.db, req.query),
  });
};

/** Staff alert streams. EventSource cannot send headers, so the portal comes as ?portal=. */
export const alertStreamRoutes: FastifyPluginAsyncZod = async (app) => {
  app.get("/alerts/:channel", {
    config: { rateLimit: false },
    schema: { tags: ["queue"], summary: "Staff alerts (SSE `alert` events): reception.alerts, lab.incoming, pharmacy.incoming", params: z.object({ channel: z.enum(Object.keys(ALERT_CHANNELS) as [AlertChannel, ...AlertChannel[]]) }), querystring: z.object({ portal: z.string() }), response: { 200: z.string().describe("text/event-stream"), 401: ErrorResponse, 403: ErrorResponse } },
    handler: async (req, reply) => {
      const auth = requireAuth(req);
      const need = ALERT_CHANNELS[req.params.channel];
      if (!auth.permissions.has(need)) throw await denied(app.deps, req, `missing ${need}`, "stream", req.params.channel);
      await app.svc.alerts.attach(req.params.channel, reply);
      return reply;
    },
  });
};
