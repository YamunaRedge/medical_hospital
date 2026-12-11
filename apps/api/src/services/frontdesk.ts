/**
 * Front-desk modules: ambulance requests, referrals, feedback and complaints, blood bank.
 *
 * Public forms (ambulance, feedback, donors, blood requests) need no account; they are rate
 * limited per IP. A requester sees an ambulance request's status only with its reference code
 * AND the mobile it was made from (no enumeration). A referrer sees the status of a referral
 * only while the patient has consented to status sharing (Consent: referral_status_sharing).
 */
import type { FastifyRequest } from "fastify";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { afterCursor, decodeCursor, pageResult } from "../lib/cursor.ts";
import { refCode } from "./ledger.ts";
import { createPatientTx, findDuplicates } from "./patients.ts";

const COMPLAINT_SLA_HOURS = 48;
const AMB_NEXT: Record<string, string[]> = { received: ["dispatched", "cancelled"], dispatched: ["arrived", "cancelled"], arrived: ["completed"], completed: [], cancelled: [] };
const REF_NEXT: Record<string, string[]> = { submitted: ["accepted", "rejected"], accepted: ["registered", "rejected"], registered: ["seen", "closed"], seen: ["closed"], closed: [], rejected: [] };

async function withRef<T>(make: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await make();
    } catch (e) {
      const target = String((e as { meta?: { target?: unknown } }).meta?.target ?? "");
      if (i < 3 && (e as { code?: string }).code === "P2002" && target.includes("refCode")) continue;
      throw e;
    }
  }
}

const ambOut = (a: Prisma.AmbulanceRequestGetPayload<object>, staff: boolean) => ({
  id: a.id,
  refCode: a.refCode,
  status: a.status,
  createdAt: a.createdAt.toISOString(),
  dispatchedAt: a.dispatchedAt?.toISOString() ?? null,
  arrivedAt: a.arrivedAt?.toISOString() ?? null,
  completedAt: a.completedAt?.toISOString() ?? null,
  ...(staff
    ? { callerName: a.callerName, callerMobile: a.callerMobile, locationText: a.locationText, landmark: a.landmark, lat: a.lat === null ? null : Number(a.lat), lng: a.lng === null ? null : Number(a.lng), condition: a.condition, vehicleId: a.vehicleId, driverId: a.driverId }
    : {}),
});

export class FrontDeskService {
  constructor(private readonly deps: Deps) {}

  // ------------------------------------------------------------ ambulance

  async requestAmbulance(req: FastifyRequest, body: { callerName: string; callerMobile: string; locationText: string; landmark?: string | null; lat?: number | null; lng?: number | null; condition?: string | null }) {
    const a = await withRef(() =>
      this.deps.db.$transaction(async (tx) => {
        const row = await tx.ambulanceRequest.create({ data: { refCode: refCode("AMB", 6), callerName: body.callerName, callerMobile: body.callerMobile, locationText: body.locationText, landmark: body.landmark ?? null, lat: body.lat ?? null, lng: body.lng ?? null, condition: body.condition ?? null } });
        await writeAudit(tx, metaOf(req), { action: "ambulance.request", entity: "AmbulanceRequest", entityId: row.id, after: snapshot({ refCode: row.refCode }) });
        await emitEvent(tx, "ambulance.requested", { type: "AmbulanceRequest", id: row.id }, { requestId: row.id, refCode: row.refCode });
        return row;
      }),
    );
    return ambOut(a, false);
  }

  async ambulanceStatus(refCodeValue: string, mobile: string) {
    const a = await this.deps.db.ambulanceRequest.findUnique({ where: { refCode: refCodeValue } });
    if (!a || a.callerMobile !== mobile) throw new ApiError("not_found", "Request not found");
    return ambOut(a, false);
  }

  async listAmbulance(q: { cursor?: string; limit: number }) {
    const c = decodeCursor(q.cursor);
    const rows = await this.deps.db.ambulanceRequest.findMany({ where: afterCursor(c), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    const page = pageResult(rows, q.limit);
    return { items: page.rows.map((a) => ambOut(a, true)), nextCursor: page.nextCursor };
  }

  async fleet() {
    const [vehicles, drivers] = await Promise.all([this.deps.db.vehicle.findMany({ orderBy: { regNo: "asc" } }), this.deps.db.driver.findMany({ orderBy: { name: "asc" } })]);
    return { vehicles: vehicles.map((v) => ({ id: v.id, regNo: v.regNo, type: v.type, status: v.status })), drivers: drivers.map((d) => ({ id: d.id, name: d.name, status: d.status })) };
  }

  async updateAmbulance(req: FastifyRequest, id: string, body: { status: "dispatched" | "arrived" | "completed" | "cancelled"; vehicleId?: string | null; driverId?: string | null }) {
    const a = await this.deps.db.ambulanceRequest.findUnique({ where: { id } });
    if (!a) throw new ApiError("not_found", "Request not found");
    if (!AMB_NEXT[a.status]!.includes(body.status)) throw new ApiError("conflict", `A ${a.status} request cannot become ${body.status}`);
    if (body.status === "dispatched" && !(body.vehicleId && body.driverId)) throw new ApiError("validation_failed", "Assign a vehicle and a driver to dispatch");
    const now = this.deps.now();
    const row = await this.deps.db.$transaction(async (tx) => {
      const n = await tx.ambulanceRequest.updateMany({
        where: { id, status: a.status },
        data: {
          status: body.status,
          ...(body.status === "dispatched" ? { vehicleId: body.vehicleId!, driverId: body.driverId!, dispatchedAt: now } : {}),
          ...(body.status === "arrived" ? { arrivedAt: now } : {}),
          ...(body.status === "completed" ? { completedAt: now } : {}),
        },
      });
      if (n.count !== 1) throw new ApiError("conflict", "The request changed meanwhile");
      if (body.status === "dispatched") await tx.vehicle.update({ where: { id: body.vehicleId! }, data: { status: "on_trip" } });
      if ((body.status === "completed" || body.status === "cancelled") && a.vehicleId) await tx.vehicle.update({ where: { id: a.vehicleId }, data: { status: "available" } });
      await writeAudit(tx, metaOf(req), { action: "ambulance.update", entity: "AmbulanceRequest", entityId: id, before: snapshot({ status: a.status }), after: snapshot({ status: body.status, vehicleId: body.vehicleId ?? null }) });
      await emitEvent(tx, "ambulance.status_changed", { type: "AmbulanceRequest", id }, { requestId: id, refCode: a.refCode, status: body.status });
      return tx.ambulanceRequest.findUniqueOrThrow({ where: { id } });
    });
    return ambOut(row, true);
  }

  // ------------------------------------------------------------ referrals

  private async referrerOf(auth: AuthContext): Promise<string> {
    const u = await this.deps.db.user.findUnique({ where: { id: auth.userId }, select: { referrerId: true } });
    if (!u?.referrerId) throw new ApiError("conflict", "This account is not linked to a referring doctor or clinic yet");
    return u.referrerId;
  }

  private async sharingConsent(patientId: string | null): Promise<boolean> {
    if (!patientId) return false;
    const c = await this.deps.db.consent.findFirst({ where: { patientId, purpose: "referral_status_sharing", withdrawnAt: null }, select: { id: true } });
    return Boolean(c);
  }

  /** Pre-registers the patient: an existing record with the same mobile and a similar name is reused. */
  async refer(req: FastifyRequest, auth: AuthContext, body: { patientName: string; patientMobile: string; patientAgeYears?: number | null; departmentId?: string | null; reason: string }) {
    const referrerId = await this.referrerOf(auth);
    if (body.departmentId && !(await this.deps.db.department.findFirst({ where: { id: body.departmentId, status: "published" } }))) throw new ApiError("not_found", "Department not found");
    const r = await withRef(() =>
      this.deps.db.$transaction(async (tx) => {
        const dups = await findDuplicates(tx, body.patientMobile, body.patientName);
        const patientId = dups[0]?.id ?? (await createPatientTx(tx, this.deps, req, { name: body.patientName, mobile: body.patientMobile, ageYears: body.patientAgeYears ?? null, gender: "unspecified", preferredLocale: "te", confirmNotDuplicate: true } as never)).id;
        const row = await tx.referral.create({ data: { refCode: refCode("R", 7), referrerId, patientId, patientName: body.patientName, patientMobile: body.patientMobile, patientAgeYears: body.patientAgeYears ?? null, departmentId: body.departmentId ?? null, reason: body.reason } });
        await writeAudit(tx, metaOf(req), { action: "referral.create", entity: "Referral", entityId: row.id, after: snapshot({ refCode: row.refCode, patientId, reusedPatient: dups.length > 0 }) });
        await emitEvent(tx, "referral.created", { type: "Referral", id: row.id }, { referralId: row.id, referrerId, patientId });
        return row;
      }),
    );
    return { id: r.id, refCode: r.refCode, status: r.status, createdAt: r.createdAt.toISOString() };
  }

  /** The referrer's own referrals. Status is hidden unless the patient consented to sharing it. */
  async myReferrals(auth: AuthContext) {
    const referrerId = await this.referrerOf(auth);
    const rows = await this.deps.db.referral.findMany({ where: { referrerId }, orderBy: { createdAt: "desc" }, take: 100 });
    const out = [];
    for (const r of rows) {
      const shared = await this.sharingConsent(r.patientId);
      out.push({ id: r.id, refCode: r.refCode, patientName: r.patientName, createdAt: r.createdAt.toISOString(), shared, status: shared ? r.status : null });
    }
    return { items: out };
  }

  async listReferrals(q: { cursor?: string; limit: number }) {
    const c = decodeCursor(q.cursor);
    const rows = await this.deps.db.referral.findMany({ where: afterCursor(c), include: { referrer: { select: { name: true, clinicName: true, town: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    const page = pageResult(rows, q.limit);
    return {
      items: page.rows.map((r) => ({ id: r.id, refCode: r.refCode, status: r.status, patientId: r.patientId, patientName: r.patientName, patientMobile: r.patientMobile, departmentId: r.departmentId, reason: r.reason, referrer: r.referrer, createdAt: r.createdAt.toISOString() })),
      nextCursor: page.nextCursor,
    };
  }

  async updateReferral(req: FastifyRequest, id: string, body: { status: "accepted" | "registered" | "seen" | "closed" | "rejected"; patientId?: string | null }) {
    const r = await this.deps.db.referral.findUnique({ where: { id } });
    if (!r) throw new ApiError("not_found", "Referral not found");
    if (!REF_NEXT[r.status]!.includes(body.status)) throw new ApiError("conflict", `A ${r.status} referral cannot become ${body.status}`);
    if (body.patientId && !(await this.deps.db.patient.findUnique({ where: { id: body.patientId }, select: { id: true } }))) throw new ApiError("not_found", "Patient not found");
    const shared = await this.sharingConsent(body.patientId ?? r.patientId);
    await this.deps.db.$transaction(async (tx) => {
      const n = await tx.referral.updateMany({ where: { id, status: r.status }, data: { status: body.status, consentToShareStatus: shared, ...(body.patientId ? { patientId: body.patientId } : {}) } });
      if (n.count !== 1) throw new ApiError("conflict", "The referral changed meanwhile");
      await writeAudit(tx, metaOf(req), { action: "referral.update", entity: "Referral", entityId: id, before: snapshot({ status: r.status }), after: snapshot({ status: body.status, shared }) });
      await emitEvent(tx, "referral.status_changed", { type: "Referral", id }, { referralId: id, referrerId: r.referrerId, status: body.status, shared });
    });
    return { id, status: body.status, shared };
  }

  // ------------------------------------------------------------ feedback and complaints

  async feedback(req: FastifyRequest, body: { departmentId?: string | null; rating: number; comment?: string | null; channel: "qr" | "web" | "portal" | "whatsapp" | "counter"; contactName?: string | null; contactMobile?: string | null }) {
    if (body.departmentId && !(await this.deps.db.department.findFirst({ where: { id: body.departmentId, status: "published" } }))) throw new ApiError("not_found", "Department not found");
    const out = await withRef(() =>
      this.deps.db.$transaction(async (tx) => {
        const f = await tx.feedback.create({ data: { departmentId: body.departmentId ?? null, rating: body.rating, comment: body.comment ?? null, channel: body.channel, contactName: body.contactName ?? null, contactMobile: body.contactMobile ?? null } });
        await emitEvent(tx, "feedback.received", { type: "Feedback", id: f.id }, { feedbackId: f.id, departmentId: f.departmentId, rating: f.rating });
        let complaintRef: string | null = null;
        if (f.rating <= 2) {
          const c = await tx.complaint.create({ data: { refCode: refCode("C", 7), feedbackId: f.id, departmentId: f.departmentId, subject: `Low score (${f.rating}/5)`, details: f.comment ?? "(no comment)", slaDueAt: new Date(this.deps.now().getTime() + COMPLAINT_SLA_HOURS * 3600_000) } });
          complaintRef = c.refCode;
          await emitEvent(tx, "feedback.low_score", { type: "Complaint", id: c.id }, { feedbackId: f.id, complaintId: c.id, departmentId: f.departmentId, rating: f.rating });
        }
        await writeAudit(tx, metaOf(req), { action: "feedback.create", entity: "Feedback", entityId: f.id, after: snapshot({ rating: f.rating, departmentId: f.departmentId, complaintRef }) });
        return { id: f.id, complaintRef };
      }),
    );
    return { received: true, ...out };
  }

  /** Per-department summary for admin (average, count, low scores) and the latest entries. */
  async feedbackReport(q: { from: string; to: string }) {
    const from = new Date(`${q.from}T00:00:00+05:30`);
    const to = new Date(new Date(`${q.to}T00:00:00+05:30`).getTime() + 86_400_000);
    const groups = await this.deps.db.feedback.groupBy({ by: ["departmentId"], where: { createdAt: { gte: from, lt: to } }, _avg: { rating: true }, _count: { _all: true } });
    const low = await this.deps.db.feedback.groupBy({ by: ["departmentId"], where: { createdAt: { gte: from, lt: to }, rating: { lte: 2 } }, _count: { _all: true } });
    const depts = await this.deps.db.department.findMany({ where: { id: { in: groups.map((g) => g.departmentId).filter((x): x is string => Boolean(x)) } }, select: { id: true, nameEn: true, nameTe: true } });
    const latest = await this.deps.db.feedback.findMany({ where: { createdAt: { gte: from, lt: to } }, orderBy: { createdAt: "desc" }, take: 50 });
    return {
      departments: groups.map((g) => ({
        departmentId: g.departmentId,
        nameEn: depts.find((d) => d.id === g.departmentId)?.nameEn ?? "General",
        nameTe: depts.find((d) => d.id === g.departmentId)?.nameTe ?? "సాధారణం",
        count: g._count._all,
        average: Math.round((g._avg.rating ?? 0) * 100) / 100,
        lowScores: low.find((l) => l.departmentId === g.departmentId)?._count._all ?? 0,
      })),
      latest: latest.map((f) => ({ id: f.id, departmentId: f.departmentId, rating: f.rating, comment: f.comment, channel: f.channel, createdAt: f.createdAt.toISOString() })),
    };
  }

  async complaints(q: { cursor?: string; limit: number }) {
    const c = decodeCursor(q.cursor);
    const rows = await this.deps.db.complaint.findMany({ where: afterCursor(c), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    const page = pageResult(rows, q.limit);
    const now = this.deps.now();
    return { items: page.rows.map((x) => ({ id: x.id, refCode: x.refCode, status: x.status, subject: x.subject, details: x.details, departmentId: x.departmentId, slaDueAt: x.slaDueAt.toISOString(), overdue: x.status !== "resolved" && x.status !== "closed" && x.slaDueAt < now, resolution: x.resolution, createdAt: x.createdAt.toISOString() })), nextCursor: page.nextCursor };
  }

  async updateComplaint(req: FastifyRequest, id: string, body: { status: "in_progress" | "resolved" | "closed"; resolution?: string | null; assignedToId?: string | null }) {
    const c = await this.deps.db.complaint.findUnique({ where: { id } });
    if (!c) throw new ApiError("not_found", "Complaint not found");
    if (c.status === "closed") throw new ApiError("conflict", "The complaint is closed");
    if (body.status === "resolved" && !(body.resolution ?? c.resolution)) throw new ApiError("validation_failed", "Write the resolution");
    if (body.assignedToId && !(await this.deps.db.user.findFirst({ where: { id: body.assignedToId, status: "active", roles: { some: { role: { permissions: { some: { permission: { key: "complaint.manage" } } } } } } } }))) throw new ApiError("validation_failed", "That account cannot handle complaints");
    await this.deps.db.$transaction(async (tx) => {
      await tx.complaint.update({ where: { id }, data: { status: body.status, ...(body.resolution !== undefined ? { resolution: body.resolution } : {}), ...(body.assignedToId !== undefined ? { assignedToId: body.assignedToId } : {}), ...(body.status === "resolved" ? { resolvedAt: this.deps.now() } : {}) } });
      await writeAudit(tx, metaOf(req), { action: "complaint.update", entity: "Complaint", entityId: id, before: snapshot({ status: c.status }), after: snapshot({ status: body.status }) });
    });
    return { id, status: body.status };
  }

  // ------------------------------------------------------------ blood bank

  async bloodStock() {
    const rows = await this.deps.db.bloodStock.findMany({ orderBy: { group: "asc" } });
    return { items: rows.map((r) => ({ group: r.group, units: r.units, updatedAt: r.updatedAt.toISOString() })) };
  }

  async setBloodStock(req: FastifyRequest, auth: AuthContext, body: { group: Prisma.BloodStockCreateInput["group"]; units: number }) {
    await this.deps.db.$transaction(async (tx) => {
      const before = await tx.bloodStock.findUnique({ where: { group: body.group } });
      await tx.bloodStock.upsert({ where: { group: body.group }, create: { group: body.group, units: body.units, updatedById: auth.userId }, update: { units: body.units, updatedById: auth.userId } });
      await writeAudit(tx, metaOf(req), { action: "bloodbank.stock.set", entity: "BloodStock", entityId: body.group, before: snapshot({ units: before?.units ?? null }), after: snapshot({ units: body.units }) });
    });
    return this.bloodStock();
  }

  async registerDonor(req: FastifyRequest, body: { name: string; mobile: string; group: Prisma.DonorRegistrationCreateInput["group"]; ageYears: number; town: string; consentContact: true }) {
    const d = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.donorRegistration.create({ data: { name: body.name, mobile: body.mobile, group: body.group, ageYears: body.ageYears, town: body.town, consentContact: true } });
      await writeAudit(tx, metaOf(req), { action: "bloodbank.donor.register", entity: "DonorRegistration", entityId: row.id, after: snapshot({ group: body.group, town: body.town }) });
      return row;
    });
    return { id: d.id, received: true };
  }

  async donors(q: { group?: string; town?: string }) {
    const rows = await this.deps.db.donorRegistration.findMany({ where: { consentContact: true, ...(q.group ? { group: q.group as never } : {}), ...(q.town ? { town: { equals: q.town, mode: "insensitive" } } : {}) }, orderBy: { createdAt: "desc" }, take: 200 });
    return { items: rows.map((d) => ({ id: d.id, name: d.name, mobile: d.mobile, group: d.group, ageYears: d.ageYears, town: d.town, lastDonatedAt: d.lastDonatedAt?.toISOString().slice(0, 10) ?? null })) };
  }

  async bloodRequest(req: FastifyRequest, body: { patientName: string; group: Prisma.BloodRequestCreateInput["group"]; unitsNeeded: number; ward?: string | null; contactMobile: string; urgency: "routine" | "urgent" | "emergency" }) {
    const r = await withRef(() =>
      this.deps.db.$transaction(async (tx) => {
        const row = await tx.bloodRequest.create({ data: { refCode: refCode("BR", 6), patientName: body.patientName, group: body.group, unitsNeeded: body.unitsNeeded, ward: body.ward ?? null, contactMobile: body.contactMobile, urgency: body.urgency } });
        await writeAudit(tx, metaOf(req), { action: "bloodbank.request", entity: "BloodRequest", entityId: row.id, after: snapshot({ group: body.group, units: body.unitsNeeded, urgency: body.urgency }) });
        await emitEvent(tx, "bloodbank.request.created", { type: "BloodRequest", id: row.id }, { requestId: row.id, group: body.group, urgency: body.urgency });
        return row;
      }),
    );
    return { id: r.id, refCode: r.refCode, status: r.status };
  }

  async bloodRequests() {
    const rows = await this.deps.db.bloodRequest.findMany({ orderBy: { createdAt: "desc" }, take: 200 });
    return { items: rows.map((r) => ({ id: r.id, refCode: r.refCode, patientName: r.patientName, group: r.group, unitsNeeded: r.unitsNeeded, ward: r.ward, contactMobile: r.contactMobile, urgency: r.urgency, status: r.status, createdAt: r.createdAt.toISOString() })) };
  }

  async updateBloodRequest(req: FastifyRequest, id: string, status: "arranging" | "fulfilled" | "closed") {
    const r = await this.deps.db.bloodRequest.findUnique({ where: { id } });
    if (!r) throw new ApiError("not_found", "Request not found");
    if (r.status === "closed") throw new ApiError("conflict", "The request is closed");
    await this.deps.db.$transaction(async (tx) => {
      await tx.bloodRequest.update({ where: { id }, data: { status } });
      await writeAudit(tx, metaOf(req), { action: "bloodbank.request.update", entity: "BloodRequest", entityId: id, before: snapshot({ status: r.status }), after: snapshot({ status }) });
    });
    return { id, status };
  }
}
