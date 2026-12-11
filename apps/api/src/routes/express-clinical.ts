import { randomBytes, randomUUID } from "node:crypto";
import type { Request, Router } from "express";
import { Router as createRouter } from "express";
import { z } from "zod";
import type { DatabaseConnection, PgConnection } from "../database/connection.ts";
import type { ExpressEnv } from "../config/env.ts";
import { FieldCipher } from "../lib/crypto.ts";
import { withTransaction } from "../database/transaction.ts";
import { validateRequest } from "../middleware/validateRequest.ts";
import { ApiError } from "../utils/ApiError.ts";
import { asyncHandler } from "../utils/asyncHandler.ts";
import { loadIdentity, verifyAccess } from "./express-auth.ts";

interface ClinicalIdentity {
  userId: string;
  patientId: string | null;
  doctorId: string | null;
  roles: string[];
  permissions: Set<string>;
}

function cookies(req: Request): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    result[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

async function callerIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<ClinicalIdentity> {
  const parsed = cookies(req);
  for (const [name, token] of Object.entries(parsed)) {
    if (!name.startsWith("nmh_at_")) continue;
    const payload = verifyAccess(env, token);
    if (!payload?.sub || !payload.sid) continue;
    const portal = String(payload.portal ?? name.replace("nmh_at_", ""));
    const session = await db.query<{ id: string }>(
      `select id from "Session" where id=$1 and "userId"=$2 and portal=$3
       and "revokedAt" is null and "expiresAt" > now() limit 1`,
      [String(payload.sid), String(payload.sub), portal],
    );
    if (!session.rows.length) continue;
    const identity = await loadIdentity(db, String(payload.sub));
    if (!identity?.user || identity.user.status !== "active") continue;
    const user = await db.query<{ patientId: string | null; doctorId: string | null }>(
      `select "patientId","doctorId" from "User" where id=$1 limit 1`,
      [String(payload.sub)],
    );
    return {
      userId: String(payload.sub),
      patientId: user.rows[0]?.patientId ?? identity.user.patientId,
      doctorId: user.rows[0]?.doctorId ?? null,
      roles: identity.roles,
      permissions: new Set(identity.permissions),
    };
  }
  throw new ApiError("session_expired", "Clinical access requires a live session");
}

async function loadVisit(db: DatabaseConnection, identity: ClinicalIdentity, visitId: string) {
  const visit = await db.query<Record<string, unknown>>(
    `select v.id,v."patientId",v."appointmentId",v."departmentId",v."doctorId",v.type,v.status,v."startedAt",v."completedAt",
            p.uhid,p.name as "patientName",
            d."nameEn" as "doctorName"
     from "Visit" v
     join "Patient" p on p.id=v."patientId"
     left join "Doctor" d on d.id=v."doctorId"
     where v.id=$1 limit 1`,
    [visitId],
  );
  if (!visit.rows[0]) throw new ApiError("not_found", "Visit not found");
  const row = visit.rows[0];
  if (identity.roles.includes("patient")) {
    if (!identity.patientId || identity.patientId !== row.patientId) throw new ApiError("not_found", "Visit not found");
  } else {
    if (!identity.permissions.has("visit.read")) {
      throw new ApiError("forbidden", "Visit read permission is required");
    }
    if (identity.roles.includes("doctor") &&
        !identity.roles.includes("admin") &&
        !identity.roles.includes("super_admin") &&
        row.doctorId !== identity.doctorId) {
      throw new ApiError("not_found", "Visit not found");
    }
  }
  return row;
}

function visitOut(row: Record<string, unknown>) {
  return {
    id: row.id,
    patientId: row.patientId,
    patientUhid: row.patientUhid ?? row.uhid ?? null,
    patientName: row.patientName ?? null,
    departmentId: row.departmentId,
    doctorId: row.doctorId ?? null,
    doctorName: row.doctorName ?? null,
    appointmentId: row.appointmentId ?? null,
    type: row.type,
    status: row.status,
    startedAt: row.startedAt instanceof Date ? row.startedAt.toISOString() : row.startedAt,
    completedAt: row.completedAt instanceof Date ? row.completedAt.toISOString() : row.completedAt ?? null,
  };
}

function clinicalCipher(env: ExpressEnv) {
  if (!env.FIELD_ENCRYPTION_KEY || !env.FIELD_ENCRYPTION_KEY_ID) {
    throw new ApiError("internal_error", "Clinical encryption is not configured");
  }
  return new FieldCipher(env.FIELD_ENCRYPTION_KEY_ID, {
    [env.FIELD_ENCRYPTION_KEY_ID]: env.FIELD_ENCRYPTION_KEY,
  });
}

export function createExpressClinicalRoutes(db: DatabaseConnection, env: ExpressEnv): Router {
  const router = createRouter();

  router.post("/visits/walk-in", validateRequest({
    body: z.object({
      patientId: z.string().min(1).max(80),
      departmentId: z.string().min(1).max(80),
      doctorId: z.string().min(1).max(80).nullish(),
      type: z.enum(["walkin", "emergency", "camp"]).default("walkin"),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    if (!identity.permissions.has("appointment.checkin")) {
      throw new ApiError("forbidden", "Appointment check-in permission is required");
    }
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const result = await withTransaction(pool, async (client) => {
      const patient = await client.query<{ id: string }>(
        `select id from "Patient" where id=$1 and "erasedAt" is null and "mergedIntoId" is null limit 1`,
        [req.body.patientId],
      );
      if (!patient.rows.length) throw new ApiError("not_found", "Patient not found");
      const department = await client.query<{ id: string }>(
        `select id from "Department" where id=$1 and status='published' limit 1`,
        [req.body.departmentId],
      );
      if (!department.rows.length) throw new ApiError("not_found", "Department not found");
      if (req.body.doctorId) {
        const link = await client.query<{ id: string }>(
          `select dd."doctorId" as id
           from "DoctorDepartment" dd
           join "Doctor" d on d.id=dd."doctorId"
           where dd."doctorId"=$1 and dd."departmentId"=$2 and d.status='published'
           limit 1`,
          [req.body.doctorId, req.body.departmentId],
        );
        if (!link.rows.length) throw new ApiError("validation_failed", "This doctor does not consult in that department");
      }

      const visit = await client.query<Record<string, unknown>>(
        `insert into "Visit"
         ("id","patientId","departmentId","doctorId","type","status","startedAt","mock")
         values ($1,$2,$3,$4,$5,'open',now(),false)
         returning id,"patientId","appointmentId","departmentId","doctorId",type,status,"startedAt","completedAt"`,
        [randomUUID(), req.body.patientId, req.body.departmentId, req.body.doctorId ?? null, req.body.type],
      );
      const visitId = String(visit.rows[0]!.id);
      const today = new Date().toISOString().slice(0, 10);
      await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`queue:${req.body.departmentId}:${today}`]);
      const last = await client.query<{ number: number }>(
        `select number from "QueueToken" where "departmentId"=$1 and "serviceDate"=$2::date order by number desc limit 1`,
        [req.body.departmentId, today],
      );
      await client.query(
        `insert into "QueueToken"
         ("id","departmentId","serviceDate","number","patientId","doctorId","visitId","status","alertOptIn","issuedAt","mock")
         values ($1,$2,$3::date,$4,$5,$6,$7,'waiting',false,now(),false)`,
        [randomUUID(), req.body.departmentId, today, (last.rows[0]?.number ?? 0) + 1,
          req.body.patientId, req.body.doctorId ?? null, visitId],
      );

      const fee = await client.query<{ consultationFeePaise: number }>(
        `select "consultationFeePaise" from "Doctor" where id=$1 limit 1`,
        [req.body.doctorId ?? ""],
      );
      const billNo = `B-${today.replace(/-/g, "")}-${randomBytes(3).toString("hex").toUpperCase()}`;
      const bill = await client.query<{ id: string }>(
        `insert into "Bill"
         ("id","billNo","patientId","visitId","status","totalPaise","discountPaise","paidPaise","refundedPaise","mock","createdAt","updatedAt")
         values ($1,$2,$3,$4,'open',0,0,0,0,false,now(),now()) returning id`,
        [randomUUID(), billNo, req.body.patientId, visitId],
      );
      const feePaise = req.body.doctorId ? fee.rows[0]?.consultationFeePaise ?? 0 : 0;
      if (feePaise > 0) {
        await client.query(
          `insert into "BillLine"
           ("id","billId",type,description,"refType","refId",qty,"unitPricePaise","gstPaise","amountPaise","createdAt")
           values ($1,$2,'consultation','Consultation','Visit',$3,1,$4,0,$4,now())`,
          [randomUUID(), bill.rows[0]!.id, visitId, feePaise],
        );
        await client.query(`update "Bill" set "totalPaise"=$2,"updatedAt"=now() where id=$1`, [bill.rows[0]!.id, feePaise]);
      }
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'visit.walkin','Visit',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, visitId,
          JSON.stringify({ patientId: req.body.patientId, departmentId: req.body.departmentId, doctorId: req.body.doctorId ?? null }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return visit.rows[0]!;
    });
    res.status(201).json(visitOut(result));
  }));

  router.get("/visits", validateRequest({
    query: z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      doctorId: z.string().min(1).max(80).optional(),
      departmentId: z.string().min(1).max(80).optional(),
      status: z.enum(["open", "completed", "cancelled"]).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      cursor: z.string().max(200).optional(),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    if (!identity.permissions.has("visit.read")) throw new ApiError("forbidden", "Visit read permission is required");
    const limit = Number(req.query.limit ?? 20);
    const values: unknown[] = [];
    const clauses = [`1=1`];
    if (req.query.status) { values.push(req.query.status); clauses.push(`v.status=$${values.length}`); }
    if (req.query.departmentId) { values.push(req.query.departmentId); clauses.push(`v."departmentId"=$${values.length}`); }
    if (req.query.doctorId) { values.push(req.query.doctorId); clauses.push(`v."doctorId"=$${values.length}`); }
    if (req.query.date) {
      values.push(`${req.query.date}T00:00:00.000Z`, `${req.query.date}T23:59:59.999Z`);
      clauses.push(`v."startedAt" >= $${values.length - 1}::timestamptz and v."startedAt" <= $${values.length}::timestamptz`);
    }
    if (identity.roles.includes("doctor") && !identity.roles.includes("admin") && !identity.roles.includes("super_admin")) {
      values.push(identity.doctorId);
      clauses.push(`v."doctorId"=$${values.length}`);
    }
    values.push(limit + 1);
    const rows = await db.query<Record<string, unknown>>(
      `select v.id,v."patientId",v."appointmentId",v."departmentId",v."doctorId",v.type,v.status,v."startedAt",v."completedAt",
              p.uhid,p.name as "patientName",d."nameEn" as "doctorName"
       from "Visit" v
       join "Patient" p on p.id=v."patientId"
       left join "Doctor" d on d.id=v."doctorId"
       where ${clauses.join(" and ")}
       order by v."startedAt" desc,v.id desc
       limit $${values.length}`,
      values,
    );
    const hasMore = rows.rows.length > limit;
    const items = rows.rows.slice(0, limit).map(visitOut);
    res.status(200).json({ items, nextCursor: hasMore ? String(items.at(-1)?.id ?? "") : null });
  }));

  router.get("/visits/:id", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    const visit = await loadVisit(db, identity, String(req.params.id));
    const notes = await db.query<{ id: string; authorUserId: string; bodyEnc: string; keyId: string; createdAt: Date }>(
      `select id,"authorUserId","bodyEnc","keyId","createdAt" from "ConsultationNote" where "visitId"=$1 order by "createdAt" asc`,
      [req.params.id],
    );
    const cipher = clinicalCipher(env);
    await db.query(
      `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
       values ($1,$2,'visit.note.read','Visit',$3,$4::jsonb,$5,$6,$7,false,now())`,
      [identity.userId, identity.roles[0] ?? null, req.params.id,
        JSON.stringify({ notes: notes.rows.length }), req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
    );
    res.status(200).json({
      ...visitOut(visit),
      notes: notes.rows.map((note) => ({
        id: note.id,
        authorUserId: note.authorUserId,
        body: cipher.decrypt(note.bodyEnc, `ConsultationNote:${req.params.id}`),
        createdAt: note.createdAt.toISOString(),
      })),
    });
  }));

  router.post("/visits/:id/notes", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({ body: z.string().trim().min(1).max(20000) }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    if (!identity.permissions.has("visit.write")) throw new ApiError("forbidden", "Visit write permission is required");
    const visit = await loadVisit(db, identity, String(req.params.id));
    if (visit.status !== "open") throw new ApiError("conflict", "Notes can only be added to an open visit");
    const cipher = clinicalCipher(env);
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const note = await withTransaction(pool, async (client) => {
      const row = await client.query<{ id: string; createdAt: Date }>(
        `insert into "ConsultationNote"
         ("id","visitId","authorUserId","bodyEnc","keyId","mock","createdAt")
         values ($1,$2,$3,$4,$5,false,now()) returning id,"createdAt"`,
        [randomUUID(), req.params.id, identity.userId,
          cipher.encrypt(req.body.body, `ConsultationNote:${req.params.id}`), cipher.keyId],
      );
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'visit.note.add','ConsultationNote',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, row.rows[0]!.id,
          JSON.stringify({ visitId: req.params.id, chars: req.body.body.length }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return row.rows[0]!;
    });
    res.status(201).json({ id: note.id, createdAt: note.createdAt.toISOString() });
  }));

  router.post("/visits/:id/complete", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({
      labTestIds: z.array(z.string().min(1).max(80)).max(50).default([]),
      packageIds: z.array(z.string().min(1).max(80)).max(10).default([]),
      prescription: z.array(z.object({
        medicineId: z.string().min(1).max(80).nullish(),
        freeText: z.string().trim().max(200).nullish(),
        dose: z.string().trim().min(1).max(60),
        frequency: z.string().trim().min(1).max(60),
        durationDays: z.number().int().min(1).max(365),
        quantity: z.number().int().min(1).max(1000),
        instructionsTe: z.string().trim().max(300).nullish(),
        instructionsEn: z.string().trim().max(300).nullish(),
      }).strict()).max(40).default([]),
      followUpDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullish(),
      followUpNoteTe: z.string().trim().max(300).nullish(),
      followUpNoteEn: z.string().trim().max(300).nullish(),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await callerIdentity(db, env, req);
    if (!identity.permissions.has("visit.write")) throw new ApiError("forbidden", "Visit write permission is required");
    const visit = await loadVisit(db, identity, String(req.params.id));
    if (visit.status !== "open") throw new ApiError("conflict", `A ${visit.status} visit cannot be completed`);
    if (req.body.prescription.length && !identity.permissions.has("prescription.write")) {
      throw new ApiError("forbidden", "Prescription write permission is required");
    }
    if ((req.body.labTestIds.length || req.body.packageIds.length || req.body.prescription.length) &&
        !identity.permissions.has("order.create")) {
      throw new ApiError("forbidden", "Clinical order permission is required");
    }
    if (req.body.followUpDate && req.body.followUpDate <= new Date().toISOString().slice(0, 10)) {
      throw new ApiError("validation_failed", "The follow-up date must be in the future");
    }
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const result = await withTransaction(pool, async (client) => {
      const completed = await client.query<{ id: string; status: string; completedAt: Date }>(
        `update "Visit" set status='completed',"completedAt"=now()
         where id=$1 and status='open'
         returning id,status,"completedAt"`,
        [req.params.id],
      );
      if (!completed.rows[0]) throw new ApiError("conflict", "The visit changed meanwhile");

      let labOrderId: string | null = null;
      if (req.body.labTestIds.length || req.body.packageIds.length) {
        const tests = req.body.labTestIds.length
          ? await client.query<{ id: string }>(`select id from "LabTest" where id=any($1::text[]) and status='published'`, [req.body.labTestIds])
          : { rows: [] };
        const packages = req.body.packageIds.length
          ? await client.query<{ id: string }>(`select id from "Package" where id=any($1::text[]) and status='published'`, [req.body.packageIds])
          : { rows: [] };
        if (tests.rows.length !== new Set(req.body.labTestIds).size || packages.rows.length !== new Set(req.body.packageIds).size) {
          throw new ApiError("validation_failed", "Unknown or unpublished lab test or package");
        }
        const order = await client.query<{ id: string }>(
          `insert into "Order" ("id","visitId","patientId",type,"orderedById","notes","mock","createdAt")
           values ($1,$2,$3,'lab',$4,null,false,now()) returning id`,
          [randomUUID(), req.params.id, visit.patientId, identity.userId],
        );
        const labOrder = await client.query<{ id: string }>(
          `insert into "LabOrder"
           ("id","orderNo","patientId",source,"clinicalOrderId",status,priority,"mock","createdAt","updatedAt")
           values ($1,$2,$3,'doctor',$4,'created','routine',false,now(),now()) returning id`,
          [randomUUID(), `L-${new Date().toISOString().slice(0,10).replace(/-/g,"")}-${randomBytes(3).toString("hex").toUpperCase()}`,
            visit.patientId, order.rows[0]!.id],
        );
        labOrderId = labOrder.rows[0]!.id;
        for (const testId of req.body.labTestIds) {
          const test = await client.query<{ pricePaise: number }>(`select "pricePaise" from "LabTest" where id=$1 limit 1`, [testId]);
          await client.query(
            `insert into "LabOrderItem" ("id","labOrderId","labTestId","packageId","pricePaise",status)
             values ($1,$2,$3,null,$4,'pending')`,
            [randomUUID(), labOrderId, testId, test.rows[0]?.pricePaise ?? 0],
          );
        }
        for (const packageId of req.body.packageIds) {
          const packageRow = await client.query<{ pricePaise: number }>(`select "pricePaise" from "Package" where id=$1 limit 1`, [packageId]);
          await client.query(
            `insert into "LabOrderItem" ("id","labOrderId","labTestId","packageId","pricePaise",status)
             values ($1,$2,null,$3,$4,'pending')`,
            [randomUUID(), labOrderId, packageId, packageRow.rows[0]?.pricePaise ?? 0],
          );
        }
      }

      let prescriptionId: string | null = null;
      if (req.body.prescription.length) {
        const prescriber = visit.doctorId ?? identity.doctorId;
        if (!prescriber) throw new ApiError("validation_failed", "A prescription needs an assigned doctor");
        const prescription = await client.query<{ id: string }>(
          `insert into "Prescription" ("id","visitId","patientId","doctorId","mock","createdAt")
           values ($1,$2,$3,$4,false,now()) returning id`,
          [randomUUID(), req.params.id, visit.patientId, prescriber],
        );
        prescriptionId = prescription.rows[0]!.id;
        for (const line of req.body.prescription) {
          await client.query(
            `insert into "PrescriptionItem"
             ("id","prescriptionId","medicineId","freeText",dose,frequency,"durationDays",quantity,"instructionsTe","instructionsEn")
             values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
            [randomUUID(), prescriptionId, line.medicineId ?? null, line.freeText ?? null,
              line.dose, line.frequency, line.durationDays, line.quantity,
              line.instructionsTe ?? null, line.instructionsEn ?? null],
          );
        }
      }

      if (req.body.followUpDate) {
        await client.query(
          `insert into "FollowUp" ("id","visitId","patientId","dueDate","noteTe","noteEn",status,"createdAt")
           values ($1,$2,$3,$4::date,$5,$6,'pending',now())`,
          [randomUUID(), req.params.id, visit.patientId, req.body.followUpDate,
            req.body.followUpNoteTe ?? null, req.body.followUpNoteEn ?? null],
        );
      }
      await client.query(
        `insert into "AuditLog" ("actorUserId","actorRole","action","entity","entityId","after","ip","userAgent","requestId","mock","createdAt")
         values ($1,$2,'visit.complete','Visit',$3,$4::jsonb,$5,$6,$7,false,now())`,
        [identity.userId, identity.roles[0] ?? null, req.params.id,
          JSON.stringify({ labOrderId, prescriptionId, followUp: Boolean(req.body.followUpDate) }),
          req.ip, req.headers["user-agent"] ?? null, req.requestId ?? null],
      );
      return { ...completed.rows[0], labOrderId, prescriptionId };
    });
    res.status(200).json({
      id: result.id,
      status: result.status,
      completedAt: result.completedAt.toISOString(),
      labOrderId: result.labOrderId,
      prescriptionId: result.prescriptionId,
    });
  }));

  return router;
}
