/**
 * Visits (clinical-lite): check-in or walk-in opens a Visit with its bill; the doctor writes
 * encrypted notes and completes the visit with lab and medicine orders, a prescription, bill
 * lines and an optional follow-up, all in one transaction with their events.
 *
 * Access: a doctor account linked to a Doctor (User.doctorId) sees and writes only visits
 * assigned to that doctor; administrators (visit.read without a doctor link) see all. Reading
 * a note is audit-logged (clinical data).
 */
import type { FastifyRequest } from "fastify";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { addDays, istDateOf, istDayStartUtc } from "../domain/slots.ts";
import { splitMrp } from "../domain/billing.ts";
import { ApiError } from "../errors.ts";
import { decodeCursor, pageResult } from "../lib/cursor.ts";
import { denied } from "../plugins/auth.ts";
import { addLinesTx, billForVisitTx, docNo } from "./ledger.ts";
import { issueTokenTx } from "./queue.ts";

type Tx = Prisma.TransactionClient;

const noteAad = (visitId: string) => `ConsultationNote:${visitId}`;

/** Opens a visit and its bill (consultation line from the doctor's fee). Caller's transaction. */
export async function startVisitTx(tx: Tx, deps: Deps, args: { patientId: string; departmentId: string; doctorId: string | null; appointmentId?: string | null; type: "opd" | "walkin" | "emergency" | "camp" }) {
  const v = await tx.visit.create({ data: { patientId: args.patientId, departmentId: args.departmentId, doctorId: args.doctorId, appointmentId: args.appointmentId ?? null, type: args.type, startedAt: deps.now() } });
  const billId = await billForVisitTx(tx, deps, v);
  if (args.doctorId) {
    const d = await tx.doctor.findUnique({ where: { id: args.doctorId }, select: { nameEn: true, consultationFeePaise: true } });
    if (d && d.consultationFeePaise > 0) {
      await addLinesTx(tx, billId, [{ type: "consultation", description: `Consultation: ${d.nameEn}`, refType: "Visit", refId: v.id, qty: 1, unitPricePaise: d.consultationFeePaise, gstPaise: 0 }]);
    }
  }
  await emitEvent(tx, "visit.started", { type: "Visit", id: v.id }, { visitId: v.id, patientId: v.patientId, departmentId: v.departmentId, doctorId: v.doctorId, billId });
  return { visit: v, billId };
}

type VisitRow = Prisma.VisitGetPayload<{ include: { patient: { select: { uhid: true; name: true } }; queueTokens: { select: { number: true; status: true } } } }>;

function visitOut(v: VisitRow) {
  return {
    id: v.id,
    patientId: v.patientId,
    patientUhid: v.patient.uhid,
    patientName: v.patient.name,
    departmentId: v.departmentId,
    doctorId: v.doctorId,
    appointmentId: v.appointmentId,
    type: v.type,
    status: v.status,
    startedAt: v.startedAt.toISOString(),
    completedAt: v.completedAt?.toISOString() ?? null,
    tokenNumber: v.queueTokens[0]?.number ?? null,
  };
}
const visitInclude = { patient: { select: { uhid: true, name: true } }, queueTokens: { select: { number: true, status: true }, take: 1 } } satisfies Prisma.VisitInclude;

export class ClinicalService {
  constructor(private readonly deps: Deps) {}

  /** The Doctor a signed-in doctor account acts as (null for admins without a doctor link). */
  private async ownDoctorId(auth: AuthContext): Promise<string | null> {
    if (!auth.roles.includes("doctor")) return null;
    const u = await this.deps.db.user.findUnique({ where: { id: auth.userId }, select: { doctorId: true } });
    return u?.doctorId ?? null;
  }

  private async loadFor(req: FastifyRequest, auth: AuthContext, id: string): Promise<VisitRow> {
    const v = await this.deps.db.visit.findUnique({ where: { id }, include: visitInclude });
    if (!v) throw new ApiError("not_found", "Visit not found");
    const own = await this.ownDoctorId(auth);
    if (auth.roles.includes("doctor") && !auth.roles.some((r) => r === "admin" || r === "super_admin")) {
      if (!own || v.doctorId !== own) {
        await denied(this.deps, req, "visit of another doctor", "Visit", id).catch(() => undefined);
        throw new ApiError("not_found", "Visit not found");
      }
    }
    return v;
  }

  async walkIn(req: FastifyRequest, body: { patientId: string; departmentId: string; doctorId?: string | null; type: "walkin" | "emergency" | "camp" }) {
    const p = await this.deps.db.patient.findUnique({ where: { id: body.patientId }, select: { id: true, erasedAt: true, mergedIntoId: true } });
    if (!p || p.erasedAt || p.mergedIntoId) throw new ApiError("not_found", "Patient not found");
    const dep = await this.deps.db.department.findFirst({ where: { id: body.departmentId, status: "published" }, select: { id: true } });
    if (!dep) throw new ApiError("not_found", "Department not found");
    if (body.doctorId) {
      const link = await this.deps.db.doctorDepartment.findFirst({ where: { doctorId: body.doctorId, departmentId: body.departmentId, doctor: { status: "published" } } });
      if (!link) throw new ApiError("validation_failed", "This doctor does not consult in that department");
    }
    const id = await this.deps.db.$transaction(async (tx) => {
      const { visit, billId } = await startVisitTx(tx, this.deps, { patientId: body.patientId, departmentId: body.departmentId, doctorId: body.doctorId ?? null, type: body.type });
      const t = await issueTokenTx(tx, this.deps, { departmentId: body.departmentId, patientId: body.patientId, doctorId: body.doctorId ?? null });
      await tx.queueToken.update({ where: { id: t.id }, data: { visitId: visit.id } });
      await writeAudit(tx, metaOf(req), { action: "visit.walkin", entity: "Visit", entityId: visit.id, after: snapshot({ patientId: body.patientId, departmentId: body.departmentId, doctorId: body.doctorId ?? null, billId, tokenNumber: t.number }) });
      return visit.id;
    });
    return visitOut(await this.deps.db.visit.findUniqueOrThrow({ where: { id }, include: visitInclude }));
  }

  async list(auth: AuthContext, q: { cursor?: string; limit: number; date?: string; doctorId?: string; departmentId?: string; status?: "open" | "completed" | "cancelled" }) {
    const own = await this.ownDoctorId(auth);
    const restricted = auth.roles.includes("doctor") && !auth.roles.some((r) => r === "admin" || r === "super_admin");
    if (restricted && !own) return { items: [], nextCursor: null };
    const c = decodeCursor(q.cursor);
    const where: Prisma.VisitWhereInput = {
      AND: [
        c ? { OR: [{ startedAt: { lt: c.createdAt } }, { startedAt: c.createdAt, id: { lt: c.id } }] } : {},
        q.date ? { startedAt: { gte: istDayStartUtc(q.date), lt: istDayStartUtc(addDays(q.date, 1)) } } : {},
        restricted ? { doctorId: own } : q.doctorId ? { doctorId: q.doctorId } : {},
        q.departmentId ? { departmentId: q.departmentId } : {},
        q.status ? { status: q.status } : {},
      ],
    };
    const rows = await this.deps.db.visit.findMany({ where, include: visitInclude, orderBy: [{ startedAt: "desc" }, { id: "desc" }], take: q.limit + 1 });
    const page = pageResult(rows.map((r) => Object.assign(r, { createdAt: r.startedAt })), q.limit);
    return { items: page.rows.map(visitOut), nextCursor: page.nextCursor };
  }

  async get(req: FastifyRequest, auth: AuthContext, id: string) {
    const v = await this.loadFor(req, auth, id);
    const notes = await this.deps.db.consultationNote.findMany({ where: { visitId: id }, orderBy: { createdAt: "asc" }, include: { author: { select: { displayName: true } } } });
    const [orders, prescriptions, followUps] = await Promise.all([
      this.deps.db.order.findMany({ where: { visitId: id }, include: { labOrder: { select: { id: true, orderNo: true, status: true } }, pharmacyOrder: { select: { id: true, orderNo: true, status: true } } } }),
      this.deps.db.prescription.findMany({ where: { visitId: id }, include: { items: true } }),
      this.deps.db.followUp.findMany({ where: { visitId: id } }),
    ]);
    if (notes.length) await writeAudit(this.deps.db, metaOf(req), { action: "visit.note.read", entity: "Visit", entityId: id, after: snapshot({ notes: notes.length }) });
    return {
      ...visitOut(v),
      notes: notes.map((n) => ({ id: n.id, author: n.author.displayName, createdAt: n.createdAt.toISOString(), body: this.deps.cipher.decrypt(n.bodyEnc, noteAad(id)) })),
      orders: orders.map((o) => ({ id: o.id, type: o.type, labOrder: o.labOrder, pharmacyOrder: o.pharmacyOrder })),
      prescriptions: prescriptions.map((p) => ({ id: p.id, items: p.items.map((i) => ({ medicineId: i.medicineId, freeText: i.freeText, dose: i.dose, frequency: i.frequency, durationDays: i.durationDays, quantity: i.quantity, instructionsTe: i.instructionsTe, instructionsEn: i.instructionsEn })) })),
      followUps: followUps.map((f) => ({ id: f.id, dueDate: f.dueDate.toISOString().slice(0, 10), status: f.status, noteTe: f.noteTe, noteEn: f.noteEn })),
    };
  }

  async addNote(req: FastifyRequest, auth: AuthContext, id: string, body: string) {
    const v = await this.loadFor(req, auth, id);
    if (v.status !== "open") throw new ApiError("conflict", "Notes can only be added to an open visit");
    const note = await this.deps.db.$transaction(async (tx) => {
      const n = await tx.consultationNote.create({ data: { visitId: id, authorUserId: auth.userId, bodyEnc: this.deps.cipher.encrypt(body, noteAad(id)), keyId: this.deps.cipher.keyId } });
      // The note text never goes into the audit log, only its existence and size.
      await writeAudit(tx, metaOf(req), { action: "visit.note.add", entity: "ConsultationNote", entityId: n.id, after: snapshot({ visitId: id, chars: body.length }) });
      return n;
    });
    return { id: note.id, createdAt: note.createdAt.toISOString() };
  }

  async complete(
    req: FastifyRequest,
    auth: AuthContext,
    id: string,
    body: { labTestIds: string[]; packageIds: string[]; prescription: { medicineId?: string | null; freeText?: string | null; dose: string; frequency: string; durationDays: number; quantity: number; instructionsTe?: string | null; instructionsEn?: string | null }[]; followUpDate?: string | null; followUpNoteTe?: string | null; followUpNoteEn?: string | null },
  ) {
    const v = await this.loadFor(req, auth, id);
    if (v.status !== "open") throw new ApiError("conflict", `A ${v.status} visit cannot be completed`);
    if (body.prescription.length && !auth.permissions.has("prescription.write")) throw await denied(this.deps, req, "missing prescription.write", "Visit", id);
    if ((body.labTestIds.length || body.packageIds.length || body.prescription.length) && !auth.permissions.has("order.create")) throw await denied(this.deps, req, "missing order.create", "Visit", id);
    const db = this.deps.db;
    const tests = await db.labTest.findMany({ where: { id: { in: body.labTestIds }, status: "published" } });
    const packages = await db.package.findMany({ where: { id: { in: body.packageIds }, status: "published" } });
    if (tests.length !== new Set(body.labTestIds).size || packages.length !== new Set(body.packageIds).size) throw new ApiError("validation_failed", "Unknown or unpublished test or package");
    const medIds = body.prescription.map((l) => l.medicineId).filter((x): x is string => Boolean(x));
    const meds = await db.medicine.findMany({ where: { id: { in: medIds }, status: "published" } });
    if (meds.length !== new Set(medIds).size) throw new ApiError("validation_failed", "Unknown or unpublished medicine");
    if (body.followUpDate && body.followUpDate <= istDateOf(this.deps.now())) throw new ApiError("validation_failed", "The follow-up date must be in the future");
    // A visit prescription names its prescriber: the visit's doctor, or the doctor completing it.
    const prescriber = v.doctorId ?? (await this.ownDoctorId(auth));
    if (body.prescription.length && !prescriber) throw new ApiError("validation_failed", "A prescription needs a doctor: assign the visit to a doctor first");

    const result = await db.$transaction(async (tx) => {
      const n = await tx.visit.updateMany({ where: { id, status: "open" }, data: { status: "completed", completedAt: this.deps.now() } });
      if (n.count !== 1) throw new ApiError("conflict", "The visit changed meanwhile");
      const billId = await billForVisitTx(tx, this.deps, v);
      let labOrderId: string | null = null;
      let pharmacyOrderId: string | null = null;

      if (tests.length || packages.length) {
        const o = await tx.order.create({ data: { visitId: id, patientId: v.patientId, type: "lab", orderedById: auth.userId } });
        const lo = await tx.labOrder.create({ data: { orderNo: docNo("L", this.deps.now()), patientId: v.patientId, source: "doctor", clinicalOrderId: o.id, status: "created" } });
        labOrderId = lo.id;
        const items = [...tests.map((t) => ({ labTestId: t.id, packageId: null, pricePaise: t.pricePaise })), ...packages.map((p) => ({ labTestId: null, packageId: p.id, pricePaise: p.pricePaise }))];
        await tx.labOrderItem.createMany({ data: items.map((i) => ({ labOrderId: lo.id, ...i })) });
        const rows = await tx.labOrderItem.findMany({ where: { labOrderId: lo.id }, select: { id: true, labTestId: true, packageId: true, pricePaise: true } });
        await addLinesTx(
          tx,
          billId,
          rows.map((r) => ({
            type: r.labTestId ? ("test" as const) : ("package" as const),
            description: r.labTestId ? `Test: ${tests.find((t) => t.id === r.labTestId)!.nameEn}` : `Package: ${packages.find((p) => p.id === r.packageId)!.nameEn}`,
            refType: "LabOrderItem",
            refId: r.id,
            qty: 1,
            unitPricePaise: r.pricePaise,
            gstPaise: 0, // healthcare services are GST-exempt
          })),
        );
        await emitEvent(tx, "order.lab.created", { type: "LabOrder", id: lo.id }, { labOrderId: lo.id, patientId: v.patientId, source: "doctor", items: rows.length });
      }

      if (body.prescription.length) {
        const rx = await tx.prescription.create({
          data: {
            visitId: id,
            patientId: v.patientId,
            doctorId: prescriber,
            items: { create: body.prescription.map((l) => ({ medicineId: l.medicineId ?? null, freeText: l.freeText ?? null, dose: l.dose, frequency: l.frequency, durationDays: l.durationDays, quantity: l.quantity, instructionsTe: l.instructionsTe ?? null, instructionsEn: l.instructionsEn ?? null })) },
          },
        });
        const dispensable = body.prescription.filter((l) => l.medicineId);
        if (dispensable.length) {
          const o = await tx.order.create({ data: { visitId: id, patientId: v.patientId, type: "pharmacy", orderedById: auth.userId } });
          const po = await tx.pharmacyOrder.create({
            data: {
              orderNo: docNo("P", this.deps.now()),
              patientId: v.patientId,
              source: "prescription",
              clinicalOrderId: o.id,
              prescriptionId: rx.id,
              status: "rx_pending",
              items: {
                create: dispensable.map((l) => {
                  const m = meds.find((x) => x.id === l.medicineId)!;
                  return { medicineId: m.id, qty: l.quantity, ...splitMrp(m.mrpPaise, m.gstRateBp) };
                }),
              },
            },
          });
          pharmacyOrderId = po.id;
          await emitEvent(tx, "order.pharmacy.created", { type: "PharmacyOrder", id: po.id }, { pharmacyOrderId: po.id, patientId: v.patientId, source: "prescription", items: dispensable.length });
        }
      }

      if (body.followUpDate) {
        await tx.followUp.create({ data: { visitId: id, patientId: v.patientId, dueDate: new Date(`${body.followUpDate}T00:00:00Z`), noteTe: body.followUpNoteTe ?? null, noteEn: body.followUpNoteEn ?? null } });
      }
      if (v.appointmentId) await tx.appointment.updateMany({ where: { id: v.appointmentId, status: { in: ["checked_in", "in_consult"] } }, data: { status: "completed" } });
      await writeAudit(tx, metaOf(req), { action: "visit.complete", entity: "Visit", entityId: id, after: snapshot({ labOrderId, pharmacyOrderId, billId, tests: tests.length, packages: packages.length, rxLines: body.prescription.length, followUp: body.followUpDate ?? null }) });
      await emitEvent(tx, "visit.completed", { type: "Visit", id }, { visitId: id, patientId: v.patientId, labOrderId, pharmacyOrderId, billId });
      return { labOrderId, pharmacyOrderId, billId };
    });
    return { ...(await this.get(req, auth, id)), ...result };
  }

  /** Visits of a patient the account may act for (no notes: those are for clinicians). */
  async mine(patientIds: Set<string>) {
    const rows = await this.deps.db.visit.findMany({ where: { patientId: { in: [...patientIds] } }, include: visitInclude, orderBy: { startedAt: "desc" }, take: 50 });
    return { items: rows.map(visitOut) };
  }
}
