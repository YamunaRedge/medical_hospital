/**
 * Appointments: slots, booking, reschedule, cancel, check-in, staff list, bulk status, waitlist.
 *
 * Concurrency: the database guarantees one booking per doctor per slot (partial unique index on
 * (doctorId, slotStart) for active bookings + an EXCLUDE constraint against overlaps). Booking
 * also takes a per-doctor-per-day advisory lock and re-generates the day's slots inside the
 * transaction, so the per-window max-tokens rule holds under concurrency too. Losers get 409
 * slot_unavailable.
 */
import { randomInt } from "node:crypto";
import type { FastifyRequest } from "fastify";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { addDays, generateSlots, istDateOf, istDayStartUtc, type SlotDayResult } from "../domain/slots.ts";
import { ApiError } from "../errors.ts";
import { afterCursor, decodeCursor, pageResult } from "../lib/cursor.ts";
import { denied } from "../plugins/auth.ts";
import { startVisitTx } from "./clinical.ts";
import { createPatientTx, type PatientService } from "./patients.ts";
import { issueTokenTx, type QueueService } from "./queue.ts";
import { bookingRules } from "./rules.ts";

type Tx = Prisma.TransactionClient;
type ApptRow = Prisma.AppointmentGetPayload<{ include: { queueToken: true } }>;

export function appointmentOut(a: ApptRow) {
  return {
    id: a.id,
    referenceCode: a.referenceCode,
    patientId: a.patientId,
    departmentId: a.departmentId,
    doctorId: a.doctorId,
    slotStart: a.slotStart.toISOString(),
    slotEnd: a.slotEnd.toISOString(),
    status: a.status,
    source: a.source,
    reason: a.reason,
    checkedInAt: a.checkedInAt?.toISOString() ?? null,
    cancelledAt: a.cancelledAt?.toISOString() ?? null,
    leaveFlagged: a.leaveFlaggedAt !== null,
    queueTokenNumber: a.queueToken?.number ?? null,
    createdAt: a.createdAt.toISOString(),
  };
}

const REF_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
const newRef = () => `A${Array.from({ length: 7 }, () => REF_ALPHABET[randomInt(REF_ALPHABET.length)]).join("")}`;
const isStaffBooker = (auth: AuthContext) => auth.permissions.has("appointment.create");

export class AppointmentService {
  constructor(
    private readonly deps: Deps,
    private readonly patients: PatientService,
    private readonly queue: QueueService,
  ) {}

  /** Generates one doctor-day of slots (inside a transaction when `db` is a tx). */
  async day(db: Tx | Deps["db"], doctorId: string, date: string): Promise<SlotDayResult> {
    const rules = await bookingRules(this.deps);
    const dayStart = istDayStartUtc(date);
    const dayEnd = istDayStartUtc(addDays(date, 1));
    const [schedules, leaves, holiday, booked] = await Promise.all([
      db.doctorSchedule.findMany({ where: { doctorId, department: { status: "published" } } }),
      db.doctorLeave.findMany({ where: { doctorId, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } } }),
      db.holiday.findUnique({ where: { date: new Date(`${date}T00:00:00Z`) } }),
      db.appointment.findMany({ where: { doctorId, activeSlot: true, slotStart: { gte: dayStart, lt: dayEnd } }, select: { slotStart: true } }),
    ]);
    return generateSlots({
      date,
      schedules: schedules.map((s) => ({ ...s, validFrom: s.validFrom?.toISOString().slice(0, 10) ?? null, validTo: s.validTo?.toISOString().slice(0, 10) ?? null })),
      leaves,
      holiday: Boolean(holiday?.emergencyOnly),
      booked: booked.map((b) => b.slotStart),
      now: this.deps.now(),
      rules: { cutoffMinutes: rules.cutoffMinutes, horizonDays: rules.horizonDays },
    });
  }

  async slots(doctorId: string, date: string) {
    const doc = await this.deps.db.doctor.findFirst({ where: { id: doctorId, status: "published" }, select: { id: true } });
    if (!doc) throw new ApiError("not_found", "Doctor not found");
    const r = await this.day(this.deps.db, doctorId, date);
    return {
      doctorId,
      date,
      closedReason: r.closedReason,
      slots: r.slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString(), status: s.status, room: s.room, departmentId: s.departmentId })),
      bookedCount: r.bookedCount,
      maxTokens: r.maxTokens,
    };
  }

  private async load(id: string): Promise<ApptRow> {
    const a = await this.deps.db.appointment.findUnique({ where: { id }, include: { queueToken: true } });
    if (!a) throw new ApiError("not_found", "Appointment not found");
    return a;
  }

  /** Staff with appointment.read, or the patient account that owns the booking (self/family). Otherwise not found. */
  private async assertAccess(auth: AuthContext, a: ApptRow) {
    if (auth.permissions.has("appointment.read")) return;
    if (auth.roles.includes("patient") && (await this.patients.reachable(auth)).has(a.patientId)) return;
    throw new ApiError("not_found", "Appointment not found");
  }

  /**
   * Changing a booking (cancel, reschedule): staff need appointment.cancel (appointment.read only
   * lets them look); a patient account may change its own or its family's bookings. Others: not found.
   */
  private async assertCanChange(req: FastifyRequest, auth: AuthContext, a: ApptRow) {
    if (auth.permissions.has("appointment.cancel")) return;
    if (auth.roles.includes("patient") && (await this.patients.reachable(auth)).has(a.patientId)) return;
    if (auth.permissions.has("appointment.read")) throw await denied(this.deps, req, "missing appointment.cancel", "Appointment", a.id);
    throw new ApiError("not_found", "Appointment not found");
  }

  /** Checks that a slot is bookable right now for this caller; returns its end. */
  private async checkSlot(db: Tx | Deps["db"], auth: AuthContext, doctorId: string, departmentId: string, slotStart: Date): Promise<Date> {
    const link = await db.doctorDepartment.findFirst({ where: { doctorId, departmentId, doctor: { status: "published" }, department: { status: "published" } } });
    if (!link) throw new ApiError("validation_failed", "This doctor does not consult in that department");
    const day = await this.day(db, doctorId, istDateOf(slotStart));
    const slot = day.slots.find((s) => s.start.getTime() === slotStart.getTime());
    if (!slot || slot.departmentId !== departmentId) throw new ApiError("slot_unavailable", "There is no such slot", { closedReason: day.closedReason });
    // Reception may book a walk-in inside the online cutoff; nobody books the past, a taken or a full slot.
    const ok = slot.status === "available" || (slot.status === "cutoff" && isStaffBooker(auth) && slot.start > this.deps.now());
    if (!ok) throw new ApiError("slot_unavailable", "That slot can no longer be booked", { status: slot.status });
    return slot.end;
  }

  /** The patient a booking is for; registers the caller's record on first booking if needed. */
  private async resolvePatient(tx: Tx, req: FastifyRequest, auth: AuthContext, body: { patientId?: string; newPatient?: Record<string, unknown> }): Promise<string> {
    if (isStaffBooker(auth)) {
      if (!body.patientId) throw new ApiError("validation_failed", "patientId is required");
      const p = await tx.patient.findUnique({ where: { id: body.patientId } });
      if (!p || p.erasedAt || p.mergedIntoId) throw new ApiError("not_found", "Patient not found");
      return p.id;
    }
    if (!auth.roles.includes("patient")) throw new ApiError("forbidden", "Not allowed");
    if (body.patientId) {
      if (!(await this.patients.reachable(auth)).has(body.patientId)) throw new ApiError("not_found", "Patient not found");
      return body.patientId;
    }
    const me = await tx.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { patientId: true, mobile: true } });
    if (me.patientId && !body.newPatient) return me.patientId;
    if (!body.newPatient) throw new ApiError("validation_failed", "Your details are needed for the first booking (newPatient)");
    const p = await createPatientTx(tx, this.deps, req, { ...(body.newPatient as object), mobile: me.mobile!, confirmNotDuplicate: false } as never);
    if (!me.patientId) await tx.user.update({ where: { id: auth.userId }, data: { patientId: p.id } });
    else await tx.familyLink.create({ data: { ownerPatientId: me.patientId, memberPatientId: p.id, relation: "other" } });
    return p.id;
  }

  async book(req: FastifyRequest, auth: AuthContext, body: { doctorId: string; departmentId: string; slotStart: string; reason?: string | null; patientId?: string; newPatient?: Record<string, unknown>; source?: string }) {
    const slotStart = new Date(body.slotStart);
    const rules = await bookingRules(this.deps);
    await this.checkSlot(this.deps.db, auth, body.doctorId, body.departmentId, slotStart); // fast fail before any write
    const source = (body.source && isStaffBooker(auth) ? body.source : isStaffBooker(auth) ? "reception" : auth.portal === "portal_patient" ? "portal" : "web") as Prisma.AppointmentCreateInput["source"];
    try {
      const id = await this.deps.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`appt:${body.doctorId}:${istDateOf(slotStart)}`}))`;
        const slotEnd = await this.checkSlot(tx, auth, body.doctorId, body.departmentId, slotStart); // again, under the lock
        const patientId = await this.resolvePatient(tx, req, auth, body);
        if (!isStaffBooker(auth)) {
          const active = await tx.appointment.count({ where: { patientId, status: "booked", slotStart: { gt: this.deps.now() } } });
          if (active >= rules.maxActivePerPatient) throw new ApiError("conflict", `At most ${rules.maxActivePerPatient} upcoming appointments per patient`);
        }
        let a: { id: string } | null = null;
        for (let i = 0; i < 3 && !a; i++) {
          try {
            a = await tx.appointment.create({
              data: { referenceCode: newRef(), patientId, departmentId: body.departmentId, doctorId: body.doctorId, slotStart, slotEnd, source, reason: body.reason ?? null, createdById: auth.userId },
              select: { id: true },
            });
          } catch (e) {
            const target = String((e as { meta?: { target?: unknown } }).meta?.target ?? "");
            if ((e as { code?: string }).code === "P2002" && target.includes("referenceCode")) continue;
            throw e;
          }
        }
        if (!a) throw new ApiError("conflict", "Please retry");
        await writeAudit(tx, metaOf(req), { action: "appointment.create", entity: "Appointment", entityId: a.id, after: snapshot({ patientId, doctorId: body.doctorId, slotStart: slotStart.toISOString(), source }) });
        await emitEvent(tx, "appointment.created", { type: "Appointment", id: a.id }, { appointmentId: a.id, patientId, doctorId: body.doctorId, departmentId: body.departmentId, slotStart: slotStart.toISOString(), source: String(source) });
        return a.id;
      });
      return appointmentOut(await this.load(id));
    } catch (e) {
      throw slotConflict(e);
    }
  }

  async getByRef(auth: AuthContext, ref: string) {
    const a = await this.deps.db.appointment.findUnique({ where: { referenceCode: ref }, include: { queueToken: true } });
    if (!a) throw new ApiError("not_found", "Appointment not found");
    await this.assertAccess(auth, a);
    return appointmentOut(a);
  }

  private async assertWindow(auth: AuthContext, a: ApptRow, minutes: number, what: string) {
    if (auth.permissions.has("appointment.cancel")) return; // staff are not bound by the online window
    if (a.slotStart.getTime() - this.deps.now().getTime() < minutes * 60_000) throw new ApiError("conflict", `Online ${what} closes ${minutes} minutes before the appointment; please call the hospital`);
  }

  async reschedule(req: FastifyRequest, auth: AuthContext, id: string, body: { slotStart: string; doctorId?: string }) {
    const a = await this.load(id);
    await this.assertCanChange(req, auth, a);
    if (a.status !== "booked") throw new ApiError("conflict", `A ${a.status} appointment cannot be rescheduled`);
    await this.assertWindow(auth, a, (await bookingRules(this.deps)).rescheduleWindowMinutes, "rescheduling");
    const doctorId = body.doctorId ?? a.doctorId!;
    const slotStart = new Date(body.slotStart);
    try {
      const newId = await this.deps.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`appt:${doctorId}:${istDateOf(slotStart)}`}))`;
        const slotEnd = await this.checkSlot(tx, auth, doctorId, a.departmentId, slotStart);
        const n = await tx.appointment.updateMany({ where: { id, status: "booked" }, data: { status: "cancelled", activeSlot: null, cancelledAt: this.deps.now(), cancelReason: "rescheduled" } });
        if (n.count !== 1) throw new ApiError("conflict", "The appointment changed meanwhile");
        const created = await tx.appointment.create({
          data: { referenceCode: newRef(), patientId: a.patientId, departmentId: a.departmentId, doctorId, slotStart, slotEnd, source: a.source, reason: a.reason, rescheduledFromId: a.id, createdById: auth.userId },
          select: { id: true },
        });
        await writeAudit(tx, metaOf(req), { action: "appointment.reschedule", entity: "Appointment", entityId: created.id, before: snapshot({ id: a.id, slotStart: a.slotStart.toISOString() }), after: snapshot({ slotStart: slotStart.toISOString(), doctorId }) });
        await emitEvent(tx, "appointment.rescheduled", { type: "Appointment", id: created.id }, { appointmentId: created.id, fromAppointmentId: a.id, slotStart: slotStart.toISOString() });
        return created.id;
      });
      return appointmentOut(await this.load(newId));
    } catch (e) {
      throw slotConflict(e);
    }
  }

  async cancel(req: FastifyRequest, auth: AuthContext, id: string, reason?: string | null) {
    const a = await this.load(id);
    await this.assertCanChange(req, auth, a);
    if (a.status !== "booked") throw new ApiError("conflict", `A ${a.status} appointment cannot be cancelled`);
    await this.assertWindow(auth, a, (await bookingRules(this.deps)).cancelWindowMinutes, "cancellation");
    await this.deps.db.$transaction(async (tx) => {
      const n = await tx.appointment.updateMany({ where: { id, status: "booked" }, data: { status: "cancelled", activeSlot: null, cancelledAt: this.deps.now(), cancelReason: reason ?? null } });
      if (n.count !== 1) throw new ApiError("conflict", "The appointment changed meanwhile");
      // Offer the freed day to the first person waiting for this doctor (or department) on that date.
      const day = new Date(`${istDateOf(a.slotStart)}T00:00:00Z`);
      const w = await tx.waitlist.findFirst({ where: { status: "waiting", departmentId: a.departmentId, preferredDate: day, OR: [{ doctorId: a.doctorId }, { doctorId: null }] }, orderBy: { createdAt: "asc" } });
      if (w) await tx.waitlist.update({ where: { id: w.id }, data: { status: "offered", offeredAt: this.deps.now() } });
      const by = auth.permissions.has("appointment.cancel") ? "staff" : "patient";
      await writeAudit(tx, metaOf(req), { action: "appointment.cancel", entity: "Appointment", entityId: id, before: snapshot({ status: "booked" }), after: snapshot({ status: "cancelled", by, reason: reason ?? null, waitlistOffered: w?.id ?? null }) });
      await emitEvent(tx, "appointment.cancelled", { type: "Appointment", id }, { appointmentId: id, by, waitlistOffered: w?.id ?? null });
    });
    return appointmentOut(await this.load(id));
  }

  async checkIn(req: FastifyRequest, id: string) {
    const a = await this.load(id);
    if (a.status !== "booked") throw new ApiError("conflict", `A ${a.status} appointment cannot be checked in`);
    if (istDateOf(a.slotStart) !== istDateOf(this.deps.now())) throw new ApiError("conflict", "Check-in is only possible on the day of the appointment");
    await this.deps.db.$transaction(async (tx) => {
      const n = await tx.appointment.updateMany({ where: { id, status: "booked" }, data: { status: "checked_in", checkedInAt: this.deps.now() } });
      if (n.count !== 1) throw new ApiError("conflict", "The appointment changed meanwhile");
      const t = await issueTokenTx(tx, this.deps, { departmentId: a.departmentId, patientId: a.patientId, doctorId: a.doctorId, appointmentId: a.id });
      // Flow 2: check-in opens the visit, and billing gets the consultation line.
      const { visit, billId } = await startVisitTx(tx, this.deps, { patientId: a.patientId, departmentId: a.departmentId, doctorId: a.doctorId, appointmentId: a.id, type: "opd" });
      await tx.queueToken.update({ where: { id: t.id }, data: { visitId: visit.id } });
      await writeAudit(tx, metaOf(req), { action: "appointment.checkin", entity: "Appointment", entityId: id, after: snapshot({ tokenNumber: t.number, visitId: visit.id, billId }) });
      await emitEvent(tx, "appointment.checked_in", { type: "Appointment", id }, { appointmentId: id, tokenId: t.id, tokenNumber: t.number });
    });
    await this.queue.publish(a.departmentId);
    return appointmentOut(await this.load(id));
  }

  async list(q: { cursor?: string; limit: number; date?: string; departmentId?: string; doctorId?: string; status?: Prisma.AppointmentWhereInput["status"]; patientId?: string }) {
    const c = decodeCursor(q.cursor);
    const where: Prisma.AppointmentWhereInput = {
      AND: [
        afterCursor(c),
        q.date ? { slotStart: { gte: istDayStartUtc(q.date), lt: istDayStartUtc(addDays(q.date, 1)) } } : {},
        q.departmentId ? { departmentId: q.departmentId } : {},
        q.doctorId ? { doctorId: q.doctorId } : {},
        q.status ? { status: q.status } : {},
        q.patientId ? { patientId: q.patientId } : {},
      ],
    };
    const rows = await this.deps.db.appointment.findMany({ where, include: { queueToken: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    const page = pageResult(rows, q.limit);
    return { items: page.rows.map(appointmentOut), nextCursor: page.nextCursor };
  }

  async bulkStatus(req: FastifyRequest, ids: string[], status: "no_show" | "completed" | "cancelled", reason?: string | null) {
    const rows = await this.deps.db.appointment.findMany({ where: { id: { in: ids } } });
    const skipped: { id: string; reason: string }[] = ids.filter((i) => !rows.some((r) => r.id === i)).map((id) => ({ id, reason: "not found" }));
    let updated = 0;
    for (const a of rows) {
      const allowed = status === "cancelled" ? a.status === "booked" : status === "no_show" ? a.status === "booked" && a.slotEnd <= this.deps.now() : ["checked_in", "in_consult"].includes(a.status);
      if (!allowed) {
        skipped.push({ id: a.id, reason: `cannot set ${status} on a ${a.status} appointment${status === "no_show" && a.slotEnd > this.deps.now() ? " that has not happened yet" : ""}` });
        continue;
      }
      await this.deps.db.$transaction(async (tx) => {
        const n = await tx.appointment.updateMany({
          where: { id: a.id, status: a.status },
          data: status === "cancelled" ? { status, activeSlot: null, cancelledAt: this.deps.now(), cancelReason: reason ?? "bulk" } : { status },
        });
        if (n.count !== 1) return;
        updated++;
        await writeAudit(tx, metaOf(req), { action: `appointment.bulk.${status}`, entity: "Appointment", entityId: a.id, before: snapshot({ status: a.status }), after: snapshot({ status }) });
        if (status === "cancelled") await emitEvent(tx, "appointment.cancelled", { type: "Appointment", id: a.id }, { appointmentId: a.id, by: "staff", waitlistOffered: null });
      });
    }
    return { updated, skipped };
  }

  async joinWaitlist(req: FastifyRequest, auth: AuthContext, body: { departmentId: string; doctorId?: string | null; preferredDate: string; patientId?: string }) {
    const patientId = isStaffBooker(auth) ? body.patientId : (body.patientId ?? auth.patientId ?? undefined);
    if (!patientId) throw new ApiError("validation_failed", "patientId is required");
    if (!isStaffBooker(auth) && !(await this.patients.reachable(auth)).has(patientId)) throw new ApiError("not_found", "Patient not found");
    const w = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.waitlist.create({ data: { patientId, departmentId: body.departmentId, doctorId: body.doctorId ?? null, preferredDate: new Date(`${body.preferredDate}T00:00:00Z`) } });
      await writeAudit(tx, metaOf(req), { action: "appointment.waitlist.join", entity: "Waitlist", entityId: row.id, after: snapshot({ patientId, departmentId: body.departmentId, preferredDate: body.preferredDate }) });
      return row;
    });
    return { id: w.id, departmentId: w.departmentId, doctorId: w.doctorId, preferredDate: w.preferredDate.toISOString().slice(0, 10), status: w.status };
  }
}

/** The DB-level double-booking guards surface as 409 slot_unavailable. */
function slotConflict(e: unknown): unknown {
  const code = (e as { code?: string }).code;
  const msg = String((e as Error).message ?? "");
  if (code === "P2002" || /23P01|Appointment_no_overlap_excl|exclusion constraint|Appointment_doctorId_slotStart_activeSlot_key/.test(msg)) {
    return new ApiError("slot_unavailable", "Someone has just booked that slot. Please choose another time.");
  }
  return e;
}
