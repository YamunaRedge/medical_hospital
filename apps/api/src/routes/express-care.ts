import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { Request, Router } from "express";
import { Router as createRouter } from "express";
import { z, ZodError } from "zod";
import type { DatabaseConnection, PgConnection } from "../database/connection.ts";
import type { ExpressEnv } from "../config/env.ts";
import { generateSlots, istDateOf, istDayStartUtc, addDays } from "../domain/slots.ts";
import { withTransaction } from "../database/transaction.ts";
import { validateRequest } from "../middleware/validateRequest.ts";
import { ApiError } from "../utils/ApiError.ts";
import { asyncHandler } from "../utils/asyncHandler.ts";
import { loadIdentity, verifyAccess } from "./express-auth.ts";

interface PatientIdentity {
  userId: string;
  patientId: string | null;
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

async function patientIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request): Promise<PatientIdentity> {
  const payload = verifyAccess(env, cookies(req).nmh_at_portal_patient ?? "");
  if (!payload?.sub || !payload.sid) throw new ApiError("session_expired", "Patient session expired");
  const sessionId = String(payload.sid);
  const userId = String(payload.sub);
  const session = await db.query<{ id: string }>(
    `select id from "Session" where id=$1 and "userId"=$2 and portal='portal_patient'
     and "revokedAt" is null and "expiresAt" > now() limit 1`,
    [sessionId, userId],
  );
  if (session.rows.length !== 1) throw new ApiError("session_expired", "Patient session expired");
  const identity = await loadIdentity(db, userId);
  if (!identity || !identity.user || identity.user.status !== "active" || !identity.roles.includes("patient")) {
    throw new ApiError("forbidden", "This account cannot use patient services");
  }
  return { userId, patientId: identity.user.patientId, roles: identity.roles, permissions: new Set(identity.permissions) };
}

async function staffIdentity(db: DatabaseConnection, env: ExpressEnv, req: Request, portal = "portal_admin") {
  const payload = verifyAccess(env, cookies(req)[`nmh_at_${portal === "portal_admin" ? "portal_admin" : "portal_reception"}`] ?? "");
  if (!payload?.sub || !payload.sid) throw new ApiError("session_expired", "Staff session expired");
  const sessionId = String(payload.sid);
  const userId = String(payload.sub);
  const session = await db.query<{ id: string }>(
    `select id from "Session" where id=$1 and "userId"=$2 and portal=$3
     and "revokedAt" is null and "expiresAt" > now() limit 1`,
    [sessionId, userId, portal],
  );
  if (session.rows.length !== 1) throw new ApiError("session_expired", "Staff session expired");
  const identity = await loadIdentity(db, userId);
  if (!identity || identity.user?.status !== "active") throw new ApiError("unauthenticated", "Authentication required");
  return { userId, roles: identity.roles, permissions: new Set(identity.permissions) };
}

async function bookingRules(db: DatabaseConnection) {
  const rows = await db.query<{ key: string; value: unknown }>(
    `select key,value from "Setting"
     where key in ('booking.cutoff_minutes','booking.horizon_days','booking.cancel_window_minutes','booking.reschedule_window_minutes','booking.max_active_per_patient')`,
  );
  const defaults = { cutoffMinutes: 30, horizonDays: 30, cancelWindowMinutes: 120, rescheduleWindowMinutes: 120, maxActivePerPatient: 3 };
  for (const row of rows.rows) {
    if (typeof row.value !== "number") continue;
    if (row.key === "booking.cutoff_minutes") defaults.cutoffMinutes = row.value;
    if (row.key === "booking.horizon_days") defaults.horizonDays = row.value;
    if (row.key === "booking.cancel_window_minutes") defaults.cancelWindowMinutes = row.value;
    if (row.key === "booking.reschedule_window_minutes") defaults.rescheduleWindowMinutes = row.value;
    if (row.key === "booking.max_active_per_patient") defaults.maxActivePerPatient = row.value;
  }
  return defaults;
}

async function slotsForDoctor(db: DatabaseConnection, doctorId: string, date: string, now = new Date()) {
  const doctor = await db.query<{ id: string }>(
    `select id from "Doctor" where id=$1 and status='published' limit 1`,
    [doctorId],
  );
  if (doctor.rows.length !== 1) throw new ApiError("not_found", "Doctor not found");

  const rules = await bookingRules(db);
  const dayStart = istDayStartUtc(date);
  const dayEnd = istDayStartUtc(addDays(date, 1));
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  const [schedules, leaves, holiday, booked] = await Promise.all([
    db.query<{
      id: string; departmentId: string; weekday: number; startMinute: number; endMinute: number;
      slotMinutes: number; maxTokens: number; room: string; validFrom: Date | null; validTo: Date | null;
    }>(
      `select id,"departmentId",weekday,"startMinute","endMinute","slotMinutes","maxTokens",room,"validFrom","validTo"
       from "DoctorSchedule" where "doctorId"=$1`,
      [doctorId],
    ),
    db.query<{ startsAt: Date; endsAt: Date }>(
      `select "startsAt","endsAt" from "DoctorLeave" where "doctorId"=$1 and "startsAt"<$3 and "endsAt">$2`,
      [doctorId, dayStart, dayEnd],
    ),
    db.query<{ emergencyOnly: boolean }>(
      `select "emergencyOnly" from "Holiday" where date=$1::date limit 1`,
      [date],
    ),
    db.query<{ slotStart: Date }>(
      `select "slotStart" from "Appointment"
       where "doctorId"=$1 and "activeSlot"=true and status='booked'
         and "slotStart">$2 and "slotStart"<$3`,
      [doctorId, dayStart, dayEnd],
    ),
  ]);
  return generateSlots({
    date,
    schedules: schedules.rows
      .filter((row) => row.weekday === weekday)
      .map((row) => ({
        id: row.id,
        departmentId: row.departmentId,
        weekday: row.weekday,
        startMinute: row.startMinute,
        endMinute: row.endMinute,
        slotMinutes: row.slotMinutes,
        maxTokens: row.maxTokens,
        room: row.room,
        validFrom: row.validFrom ? istDateOf(row.validFrom) : null,
        validTo: row.validTo ? istDateOf(row.validTo) : null,
      })),
    leaves: leaves.rows,
    holiday: holiday.rows[0]?.emergencyOnly === true,
    booked: booked.rows.map((row) => row.slotStart),
    now,
    rules: { cutoffMinutes: rules.cutoffMinutes, horizonDays: rules.horizonDays },
  });
}

function appointmentOut(row: {
  id: string; referenceCode: string; patientId: string; departmentId: string; doctorId: string | null;
  slotStart: Date; slotEnd: Date; status: string; source: string; reason: string | null;
  checkedInAt: Date | null; cancelledAt: Date | null; leaveFlaggedAt: Date | null; createdAt: Date;
}) {
  return {
    id: row.id,
    referenceCode: row.referenceCode,
    patientId: row.patientId,
    departmentId: row.departmentId,
    doctorId: row.doctorId,
    slotStart: row.slotStart.toISOString(),
    slotEnd: row.slotEnd.toISOString(),
    status: row.status,
    source: row.source,
    reason: row.reason,
    checkedInAt: row.checkedInAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    leaveFlagged: row.leaveFlaggedAt !== null,
    queueTokenNumber: null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function createPatientForBooking(client: Parameters<Parameters<typeof withTransaction>[1]>[0], identity: PatientIdentity, name: string, mobile: string) {
  const existingUser = await client.query<{ patientId: string | null }>(
    `select "patientId" from "User" where id=$1 limit 1`,
    [identity.userId],
  );
  if (existingUser.rows[0]?.patientId) return existingUser.rows[0].patientId;
  const existingPatient = await client.query<{ id: string }>(
    `select id from "Patient" where mobile=$1 and "erasedAt" is null order by "createdAt" asc limit 1`,
    [mobile],
  );
  if (existingPatient.rows[0]) {
    await client.query(`update "User" set "patientId"=$2,"updatedAt"=now() where id=$1`, [identity.userId, existingPatient.rows[0].id]);
    return existingPatient.rows[0].id;
  }
  const year = new Date().getUTCFullYear();
  await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`uhid:${year}`]);
  const count = await client.query<{ n: number }>(
    `select count(*)::int n from "Patient" where uhid like $1`,
    [`NMH-${year}-%`],
  );
  const uhid = `NMH-${year}-${String(count.rows[0]?.n ? count.rows[0].n + 1 : 1).padStart(6, "0")}`;
  const patient = await client.query<{ id: string }>(
    `insert into "Patient" ("id","uhid","name","mobile","preferredLocale","mock","createdAt","updatedAt")
     values ($1,$2,$3,$4,'te',false,now(),now()) returning id`,
    [randomUUID(), uhid, name, mobile],
  );
  await client.query(`update "User" set "patientId"=$2,"updatedAt"=now() where id=$1`, [identity.userId, patient.rows[0]!.id]);
  return patient.rows[0]!.id;
}

export function createExpressCareRoutes(db: DatabaseConnection, env: ExpressEnv): Router {
  const router = createRouter();

  router.get("/appointments/slots", validateRequest({
    query: z.object({
      doctorId: z.string().min(1).max(80),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const result = await slotsForDoctor(db, String(req.query.doctorId), String(req.query.date));
    res.status(200).json({
      doctorId: String(req.query.doctorId),
      date: String(req.query.date),
      closedReason: result.closedReason,
      slots: result.slots.map((slot) => ({
        start: slot.start.toISOString(),
        end: slot.end.toISOString(),
        status: slot.status,
        room: slot.room,
        departmentId: slot.departmentId,
      })),
      bookedCount: result.bookedCount,
      maxTokens: result.maxTokens,
    });
  }));

  router.post("/appointments", validateRequest({
    body: z.object({
      doctorId: z.string().min(1).max(80),
      departmentId: z.string().min(1).max(80),
      slotStart: z.string().datetime(),
      reason: z.string().trim().max(500).nullish(),
      patientId: z.string().min(1).max(80).optional(),
      newPatient: z.object({ name: z.string().trim().min(2).max(120) }).strict().optional(),
      source: z.enum(["web", "whatsapp", "call", "walkin", "referral", "reception", "portal"]).optional(),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const key = req.headers["idempotency-key"];
    if (typeof key !== "string" || !/^[A-Za-z0-9_-]{8,128}$/.test(key)) {
      throw new ApiError("bad_request", "Idempotency-Key header (8-128 characters) is required");
    }
    const identity = await patientIdentity(db, env, req);
    const user = await db.query<{ mobile: string | null }>(`select mobile from "User" where id=$1 limit 1`, [identity.userId]);
    const mobile = user.rows[0]?.mobile;
    if (!mobile) throw new ApiError("validation_failed", "A verified mobile number is required");
    const requestHash = createHash("sha256").update(JSON.stringify(req.body)).digest("hex");

    const previous = await db.query<{ requestHash: string; statusCode: number | null; responseBody: unknown }>(
      `select "requestHash","statusCode","responseBody" from "IdempotencyRecord"
       where key=$1 and route='POST /v1/appointments' and "actorKey"=$2 limit 1`,
      [key, identity.userId],
    );
    if (previous.rows.length) {
      const row = previous.rows[0]!;
      if (row.requestHash !== requestHash) throw new ApiError("idempotency_conflict", "This Idempotency-Key was used with a different request");
      if (row.statusCode === null) throw new ApiError("conflict", "The original request is still being processed");
      res.status(row.statusCode).setHeader("idempotent-replay", "true").json(row.responseBody);
      return;
    }

    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const result = await withTransaction(pool, async (client) => {
      await client.query(
        `insert into "IdempotencyRecord" ("id","key","route","actorKey","requestHash","expiresAt")
         values ($1,$2,'POST /v1/appointments',$3,$4,$5)`,
        [randomUUID(), key, identity.userId, requestHash, new Date(Date.now() + 24 * 60 * 60 * 1000)],
      );
      const body = req.body as {
        doctorId: string; departmentId: string; slotStart: string; reason?: string | null;
        patientId?: string; newPatient?: { name: string }; source?: string;
      };
      const slotStart = new Date(body.slotStart);
      await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`appt:${body.doctorId}:${istDateOf(slotStart)}`]);

      const link = await client.query<{ id: string }>(
        `select dd."doctorId" as id
         from "DoctorDepartment" dd
         join "Doctor" d on d.id=dd."doctorId"
         join "Department" dep on dep.id=dd."departmentId"
         where dd."doctorId"=$1 and dd."departmentId"=$2
           and d.status='published' and dep.status='published' limit 1`,
        [body.doctorId, body.departmentId],
      );
      if (!link.rows.length) throw new ApiError("validation_failed", "This doctor does not consult in that department");

      const resultSlots = await slotsForDoctor(db, body.doctorId, istDateOf(slotStart), new Date());
      const slot = resultSlots.slots.find((item) => item.start.getTime() === slotStart.getTime() && item.departmentId === body.departmentId);
      if (!slot || slot.status !== "available") throw new ApiError("slot_unavailable", "That slot can no longer be booked");

      let patientId = identity.patientId;
      if (body.patientId) {
        const reachable = await client.query<{ id: string }>(
          `select id from "Patient" where id=$1 and "erasedAt" is null
             and (id=$2 or exists (
               select 1 from "FamilyLink" fl
               where fl."ownerPatientId"=$2 and fl."memberPatientId"=$1
             )) limit 1`,
          [body.patientId, identity.patientId],
        );
        if (!reachable.rows.length) throw new ApiError("not_found", "Patient not found");
        patientId = body.patientId;
      } else if (!patientId && body.newPatient) {
        patientId = await createPatientForBooking(client, identity, body.newPatient.name, mobile);
      } else if (!patientId) {
        throw new ApiError("validation_failed", "Your patient details are required");
      }

      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let referenceCode = "";
      for (let index = 0; index < 8; index++) {
        referenceCode += alphabet[randomBytes(1)[0]! % alphabet.length];
      }
      const appointment = await client.query<{
        id: string; referenceCode: string; patientId: string; departmentId: string; doctorId: string | null;
        slotStart: Date; slotEnd: Date; status: string; source: string; reason: string | null;
        checkedInAt: Date | null; cancelledAt: Date | null; leaveFlaggedAt: Date | null; createdAt: Date;
      }>(
        `insert into "Appointment"
         ("id","referenceCode","patientId","departmentId","doctorId","slotStart","slotEnd","activeSlot","source","status","reason","createdById","mock","createdAt","updatedAt")
         values ($1,$2,$3,$4,$5,$6,$7,true,$8,'booked',$9,$10,false,now(),now())
         returning id,"referenceCode","patientId","departmentId","doctorId","slotStart","slotEnd",status,source,reason,
                   "checkedInAt","cancelledAt","leaveFlaggedAt","createdAt"`,
        [randomUUID(), referenceCode, patientId, body.departmentId, body.doctorId, slotStart, slot.end, body.source ?? "portal", body.reason ?? null, identity.userId],
      );
      const out = appointmentOut(appointment.rows[0]!);
      await client.query(
        `update "IdempotencyRecord" set "statusCode"=201,"responseBody"=$5::jsonb
         where key=$1 and route='POST /v1/appointments' and "actorKey"=$2`,
        [key, identity.userId, null, null, JSON.stringify(out)],
      );
      return out;
    });
    res.status(201).setHeader("idempotent-replay", "false").json(result);
  }));

  router.post("/appointments/:id/reschedule", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({
      slotStart: z.string().datetime(),
      doctorId: z.string().min(1).max(80).optional(),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await patientIdentity(db, env, req);
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const result = await withTransaction(pool, async (client) => {
      const current = await client.query<{
        id: string; patientId: string; departmentId: string; doctorId: string | null;
        slotStart: Date; status: string;
      }>(
        `select id,"patientId","departmentId","doctorId","slotStart",status
         from "Appointment" where id=$1 limit 1`,
        [req.params.id],
      );
      if (!current.rows[0]) throw new ApiError("not_found", "Appointment not found");
      const row = current.rows[0];
      if (row.patientId !== identity.patientId && !identity.permissions.has("appointment.cancel")) {
        throw new ApiError("not_found", "Appointment not found");
      }
      if (row.status !== "booked") throw new ApiError("conflict", `A ${row.status} appointment cannot be rescheduled`);
      const doctorId = req.body.doctorId ?? row.doctorId;
      if (!doctorId) throw new ApiError("validation_failed", "A doctor is required");
      const slotStart = new Date(req.body.slotStart);
      await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`appt:${doctorId}:${istDateOf(slotStart)}`]);
      const generated = await slotsForDoctor(db, doctorId, istDateOf(slotStart), new Date());
      const slot = generated.slots.find((item) => item.start.getTime() === slotStart.getTime() && item.departmentId === row.departmentId);
      if (!slot || slot.status !== "available") throw new ApiError("slot_unavailable", "That slot can no longer be booked");
      await client.query(
        `update "Appointment"
         set status='cancelled',"cancelledAt"=now(),"activeSlot"=null,"cancelReason"='rescheduled',"updatedAt"=now()
         where id=$1 and status='booked'`,
        [row.id],
      );
      const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
      let referenceCode = "";
      for (let index = 0; index < 8; index++) referenceCode += alphabet[randomBytes(1)[0]! % alphabet.length];
      const created = await client.query<{
        id: string; referenceCode: string; patientId: string; departmentId: string; doctorId: string | null;
        slotStart: Date; slotEnd: Date; status: string; source: string; reason: string | null;
        checkedInAt: Date | null; cancelledAt: Date | null; leaveFlaggedAt: Date | null; createdAt: Date;
      }>(
        `insert into "Appointment"
         ("id","referenceCode","patientId","departmentId","doctorId","slotStart","slotEnd","activeSlot","source","status","reason","rescheduledFromId","createdById","mock","createdAt","updatedAt")
         values ($1,$2,$3,$4,$5,$6,$7,true,'portal','booked',null,$8,$9,false,now(),now())
         returning id,"referenceCode","patientId","departmentId","doctorId","slotStart","slotEnd",status,source,reason,
                   "checkedInAt","cancelledAt","leaveFlaggedAt","createdAt"`,
        [randomUUID(), referenceCode, row.patientId, row.departmentId, doctorId, slotStart, slot.end, row.id, identity.userId],
      );
      return appointmentOut(created.rows[0]!);
    });
    res.status(200).json(result);
  }));

  router.post("/appointments/:id/cancel", validateRequest({
    params: z.object({ id: z.string().min(1).max(80) }).strict(),
    body: z.object({ reason: z.string().trim().max(300).nullish() }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await patientIdentity(db, env, req);
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const result = await withTransaction(pool, async (client) => {
      const appointment = await client.query<{
        id: string; referenceCode: string; patientId: string; departmentId: string; doctorId: string | null;
        slotStart: Date; slotEnd: Date; status: string; source: string; reason: string | null;
        checkedInAt: Date | null; cancelledAt: Date | null; leaveFlaggedAt: Date | null; createdAt: Date;
      }>(
        `select id,"referenceCode","patientId","departmentId","doctorId","slotStart","slotEnd",status,source,reason,
                "checkedInAt","cancelledAt","leaveFlaggedAt","createdAt"
         from "Appointment" where id=$1 limit 1`,
        [req.params.id],
      );
      if (!appointment.rows[0]) throw new ApiError("not_found", "Appointment not found");
      const row = appointment.rows[0];
      if (row.patientId !== identity.patientId && !identity.permissions.has("appointment.cancel")) {
        throw new ApiError("not_found", "Appointment not found");
      }
      if (row.status !== "booked") throw new ApiError("conflict", `A ${row.status} appointment cannot be cancelled`);
      const cancelled = await client.query<typeof row>(
        `update "Appointment"
         set status='cancelled',"cancelledAt"=now(),"activeSlot"=null,"cancelReason"=$2,"updatedAt"=now()
         where id=$1 and status='booked'
         returning id,"referenceCode","patientId","departmentId","doctorId","slotStart","slotEnd",status,source,reason,
                   "checkedInAt","cancelledAt","leaveFlaggedAt","createdAt"`,
        [row.id, typeof req.body.reason === "string" ? req.body.reason : "cancelled by patient"],
      );
      if (!cancelled.rows[0]) throw new ApiError("conflict", "The appointment changed meanwhile");
      return appointmentOut(cancelled.rows[0]);
    });
    res.status(200).json(result);
  }));

  router.post("/queue/tokens", asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("queue.manage")) throw new ApiError("forbidden", "Queue management permission is required");
    let body;
    try {
      body = z.object({
      departmentId: z.string().min(1).max(80),
      patientId: z.string().min(1).max(80).nullish(),
      doctorId: z.string().min(1).max(80).nullish(),
      appointmentId: z.string().min(1).max(80).nullish(),
      alertOptIn: z.boolean().optional(),
      }).strict().parse(req.body);
    } catch (error) {
      if (error instanceof ZodError) throw new ApiError("validation_failed", "Request validation failed", error.issues);
      throw error;
    }
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const token = await withTransaction(pool, async (client) => {
      const dept = await client.query<{ id: string }>(`select id from "Department" where id=$1 limit 1`, [body.departmentId]);
      if (!dept.rows.length) throw new ApiError("not_found", "Department not found");
      const today = istDateOf(new Date());
      await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`queue:${body.departmentId}:${today}`]);
      const last = await client.query<{ number: number }>(
        `select number from "QueueToken" where "departmentId"=$1 and "serviceDate"=$2::date order by number desc limit 1`,
        [body.departmentId, today],
      );
      const number = (last.rows[0]?.number ?? 0) + 1;
      const row = await client.query<{
        id: string; departmentId: string; serviceDate: Date; number: number; status: string;
        doctorId: string | null; counter: string | null; issuedAt: Date;
        calledAt: Date | null; completedAt: Date | null;
      }>(
        `insert into "QueueToken"
         ("id","departmentId","serviceDate","number","patientId","doctorId","appointmentId","status","counter","alertOptIn","issuedAt","mock")
         values ($1,$2,$3::date,$4,$5,$6,$7,'waiting',null,$8,now(),false)
         returning id,"departmentId","serviceDate",number,status,"doctorId",counter,"issuedAt","calledAt","completedAt"`,
        [randomUUID(), body.departmentId, today, number, body.patientId ?? null, body.doctorId ?? null, body.appointmentId ?? null, body.alertOptIn ?? false],
      );
      return row.rows[0]!;
    });
    res.status(201).json({
      id: token.id,
      departmentId: token.departmentId,
      serviceDate: token.serviceDate.toISOString().slice(0, 10),
      number: token.number,
      status: token.status,
      doctorId: token.doctorId,
      counter: token.counter,
      issuedAt: token.issuedAt.toISOString(),
      calledAt: token.calledAt?.toISOString() ?? null,
      completedAt: token.completedAt?.toISOString() ?? null,
    });
  }));

  router.post("/queue/:departmentId/call-next", validateRequest({
    params: z.object({ departmentId: z.string().min(1).max(80) }).strict(),
    body: z.object({ counter: z.string().trim().min(1).max(20).nullish(), doctorId: z.string().min(1).max(80).nullish() }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("queue.manage")) throw new ApiError("forbidden", "Queue management permission is required");
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const token = await withTransaction(pool, async (client) => {
      const today = istDateOf(new Date());
      await client.query(`select pg_advisory_xact_lock(hashtext($1))`, [`queue:${req.params.departmentId}:${today}`]);
      const next = await client.query<{ id: string }>(
        `select id from "QueueToken"
         where "departmentId"=$1 and "serviceDate"=$2::date and status='waiting'
         order by number asc limit 1`,
        [req.params.departmentId, today],
      );
      if (!next.rows[0]) throw new ApiError("not_found", "Nobody is waiting");
      const updated = await client.query<{
        id: string; departmentId: string; serviceDate: Date; number: number; status: string;
        doctorId: string | null; counter: string | null; issuedAt: Date;
        calledAt: Date | null; completedAt: Date | null;
      }>(
        `update "QueueToken"
         set status='called',"calledAt"=now(),counter=$3,"doctorId"=coalesce("doctorId",$4)
         where id=$1
         returning id,"departmentId","serviceDate",number,status,"doctorId",counter,"issuedAt","calledAt","completedAt"`,
        [next.rows[0].id, null, req.body.counter ?? null, req.body.doctorId ?? null],
      );
      return updated.rows[0]!;
    });
    res.status(200).json({
      id: token.id,
      departmentId: token.departmentId,
      serviceDate: token.serviceDate.toISOString().slice(0, 10),
      number: token.number,
      status: token.status,
      doctorId: token.doctorId,
      counter: token.counter,
      issuedAt: token.issuedAt.toISOString(),
      calledAt: token.calledAt?.toISOString() ?? null,
      completedAt: token.completedAt?.toISOString() ?? null,
    });
  }));

  router.post("/queue/tokens/:id/:action", validateRequest({
    params: z.object({
      id: z.string().min(1).max(80),
      action: z.enum(["skip", "recall", "serve", "complete"]),
    }).strict(),
  }), asyncHandler(async (req, res) => {
    const identity = await staffIdentity(db, env, req);
    if (!identity.permissions.has("queue.manage")) throw new ApiError("forbidden", "Queue management permission is required");
    const mapping = {
      skip: { status: "skipped", column: "skippedAt" },
      recall: { status: "called", column: "calledAt" },
      serve: { status: "serving", column: "servingAt" },
      complete: { status: "done", column: "completedAt" },
    } as const;
    const action = String(req.params.action) as keyof typeof mapping;
    const transition = mapping[action];
    const pool = (db as PgConnection).getPool();
    if (!pool) throw new ApiError("internal_error", "Database is not configured");
    const token = await withTransaction(pool, async (client) => {
      const row = await client.query<{ id: string }>(`select id from "QueueToken" where id=$1 limit 1`, [req.params.id]);
      if (!row.rows[0]) throw new ApiError("not_found", "Queue token not found");
      const updated = await client.query<{
        id: string; departmentId: string; serviceDate: Date; number: number; status: string;
        doctorId: string | null; counter: string | null; issuedAt: Date;
        calledAt: Date | null; completedAt: Date | null;
      }>(
        `update "QueueToken" set status=$2,"${transition.column}"=now() where id=$1
         returning id,"departmentId","serviceDate",number,status,"doctorId",counter,"issuedAt","calledAt","completedAt"`,
        [req.params.id, transition.status],
      );
      return updated.rows[0]!;
    });
    res.status(200).json({
      id: token.id,
      departmentId: token.departmentId,
      serviceDate: token.serviceDate.toISOString().slice(0, 10),
      number: token.number,
      status: token.status,
      doctorId: token.doctorId,
      counter: token.counter,
      issuedAt: token.issuedAt.toISOString(),
      calledAt: token.calledAt?.toISOString() ?? null,
      completedAt: token.completedAt?.toISOString() ?? null,
    });
  }));

  router.get("/queue/:departmentId/status", validateRequest({
    params: z.object({ departmentId: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const today = istDateOf(new Date());
    const dept = await db.query<{ id: string }>(`select id from "Department" where id=$1 and status='published' limit 1`, [req.params.departmentId]);
    if (!dept.rows.length) throw new ApiError("not_found", "Department not found");
    const tokens = await db.query<{ number: number; status: string; counter: string | null }>(
      `select number,status,counter from "QueueToken"
       where "departmentId"=$1 and "serviceDate"=$2::date
       order by number asc`,
      [req.params.departmentId, today],
    );
    const serving = tokens.rows.filter((token) => token.status === "called" || token.status === "serving");
    const waiting = tokens.rows.filter((token) => token.status === "waiting").length;
    res.status(200).json({
      departmentId: req.params.departmentId,
      serviceDate: today,
      nowServing: serving.map((token) => ({ number: token.number, counter: token.counter })),
      waiting,
      avgConsultSeconds: 600,
      avgSource: "schedule",
      estimatedWaitMinutesForNext: waiting ? Math.ceil(waiting * 10 / 60) : 0,
      updatedAt: new Date().toISOString(),
    });
  }));

  router.get("/queue/:departmentId/number/:number", validateRequest({
    params: z.object({ departmentId: z.string().min(1).max(80), number: z.coerce.number().int().min(1).max(9999) }).strict(),
  }), asyncHandler(async (req, res) => {
    const today = istDateOf(new Date());
    const token = await db.query<{ number: number; status: string; counter: string | null }>(
      `select number,status,counter from "QueueToken"
       where "departmentId"=$1 and "serviceDate"=$2::date and number=$3 limit 1`,
      [req.params.departmentId, today, req.params.number],
    );
    if (!token.rows.length) throw new ApiError("not_found", "No token with this number today");
    const row = token.rows[0]!;
    const ahead = await db.query<{ count: number }>(
      `select count(*)::int count from "QueueToken"
       where "departmentId"=$1 and "serviceDate"=$2::date and status='waiting' and number<$3`,
      [req.params.departmentId, today, row.number],
    );
    const status = await db.query<{ number: number; counter: string | null }>(
      `select number,counter from "QueueToken"
       where "departmentId"=$1 and "serviceDate"=$2::date and status in ('called','serving')
       order by number asc`,
      [req.params.departmentId, today],
    );
    res.status(200).json({
      number: row.number,
      status: row.status,
      counter: row.counter,
      ahead: row.status === "waiting" ? ahead.rows[0]?.count ?? 0 : 0,
      estimatedWaitMinutes: row.status === "waiting" ? (ahead.rows[0]?.count ?? 0) * 10 : 0,
      nowServing: status.rows.map((item) => item.number),
      updatedAt: new Date().toISOString(),
    });
  }));

  router.get("/stream/queue/:departmentId", validateRequest({
    params: z.object({ departmentId: z.string().min(1).max(80) }).strict(),
  }), asyncHandler(async (req, res) => {
    const dept = await db.query<{ id: string }>(
      `select id from "Department" where id=$1 and status='published' limit 1`,
      [req.params.departmentId],
    );
    if (!dept.rows.length) throw new ApiError("not_found", "Department not found");
    res.status(200);
    res.setHeader("content-type", "text/event-stream; charset=utf-8");
    res.setHeader("cache-control", "no-store");
    res.setHeader("connection", "keep-alive");
    res.setHeader("x-accel-buffering", "no");
    res.flushHeaders();

    let stopped = false;
    const sendStatus = async () => {
      if (stopped) return;
      const today = istDateOf(new Date());
      const tokens = await db.query<{ number: number; status: string; counter: string | null }>(
        `select number,status,counter from "QueueToken"
         where "departmentId"=$1 and "serviceDate"=$2::date
         order by number asc`,
        [req.params.departmentId, today],
      );
      const serving = tokens.rows.filter((token) => token.status === "called" || token.status === "serving");
      const waiting = tokens.rows.filter((token) => token.status === "waiting").length;
      const payload = {
        departmentId: req.params.departmentId,
        serviceDate: today,
        nowServing: serving.map((token) => ({ number: token.number, counter: token.counter })),
        waiting,
        avgConsultSeconds: 600,
        avgSource: "schedule",
        estimatedWaitMinutesForNext: waiting ? Math.ceil(waiting * 10 / 60) : 0,
        updatedAt: new Date().toISOString(),
      };
      res.write(`event: status\ndata: ${JSON.stringify(payload)}\n\n`);
    };
    await sendStatus();
    const timer = setInterval(() => void sendStatus(), 5000);
    req.on("close", () => {
      stopped = true;
      clearInterval(timer);
      res.end();
    });
  }));

  return router;
}
