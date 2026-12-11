import { createHmac, createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import type { Router, Request, Response } from "express";
import { Router as createRouter } from "express";
import type { DatabaseConnection } from "../database/connection.ts";
import type { ExpressEnv } from "../config/env.ts";
import { FieldCipher } from "../lib/crypto.ts";
import { verifyAgainstDummy, verifyPassword } from "../lib/password.ts";
import { base32Decode, verifyTotp } from "../lib/totp.ts";
import { ApiError, isApiError } from "../utils/ApiError.ts";
import { asyncHandler } from "../utils/asyncHandler.ts";

const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;

const ADMIN_ROLES = new Set(["super_admin", "admin", "viewer", "content_editor", "reception", "lab"]);

async function failSecondFactor(
  db: DatabaseConnection,
  user: { id: string },
  identifier: string,
  ip: string | undefined,
): Promise<never> {
  const failure = await db.query<{ locked: boolean }>(
    `update "User"
     set "failedLoginCount"=case when "failedLoginCount">=4 then 0 else "failedLoginCount"+1 end,
         "lockedUntil"=case when "failedLoginCount">=4 then $2 else "lockedUntil" end,
         "updatedAt"=now()
     where id=$1
     returning ("lockedUntil" is not null and "lockedUntil">now()) as locked`,
    [user.id, new Date(Date.now() + LOCKOUT_MS)],
  );
  const locked = failure.rows[0]?.locked === true;
  await db.query(
    `insert into "LoginAttempt" ("id","identifier","userId","ip","success","reason")
     values ($1,$2,$3,$4,false,'bad_totp')`,
    [randomUUID(), identifier, user.id, ip],
  );
  throw locked
    ? new ApiError("account_locked", "Too many wrong tries. The account is locked for a while.")
    : new ApiError("invalid_credentials", "Wrong username or password");
}

function cookies(req: Request): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const index = part.indexOf("=");
    if (index < 1) continue;
    const key = part.slice(0, index).trim();
    result[key] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return result;
}

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function base64Url(value: Buffer | string): string {
  return Buffer.isBuffer(value) ? value.toString("base64url") : Buffer.from(value).toString("base64url");
}

function signAccess(env: ExpressEnv, payload: Record<string, unknown>): string {
  if (!env.JWT_SECRET) throw new ApiError("internal_error", "JWT secret is not configured");
  const head = base64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const body = base64Url(JSON.stringify(payload));
  const signature = createHmac("sha256", env.JWT_SECRET).update(`${head}.${body}`).digest();
  return `${head}.${body}.${base64Url(signature)}`;
}

export function verifyAccess(env: ExpressEnv, token: string): Record<string, unknown> | null {
  if (!env.JWT_SECRET) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  const head = parts[0];
  const body = parts[1];
  const encodedSignature = parts[2];
  const signature = createHmac("sha256", env.JWT_SECRET).update(`${head}.${body}`).digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(encodedSignature, "base64url");
  } catch {
    return null;
  }
  if (provided.length !== signature.length || !timingSafeEqual(provided, signature)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Record<string, unknown>;
    if (typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function setCookie(res: Response, name: string, value: string, maxAge: number, path: string): void {
  const secure = process.env.NODE_ENV === "production";
  res.append("Set-Cookie", `${name}=${encodeURIComponent(value)}; Max-Age=${Math.floor(maxAge / 1000)}; Path=${path}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`);
}

function clearCookie(res: Response, name: string, path: string): void {
  res.append("Set-Cookie", `${name}=; Max-Age=0; Path=${path}; HttpOnly; SameSite=Lax`);
}

export async function loadIdentity(db: DatabaseConnection, userId: string) {
  const user = await db.query<{
    id: string;
    status: string;
    displayName: string;
    preferredLocale: string;
    patientId: string | null;
  }>(
    `select u.id,u.status,u."displayName",u."preferredLocale",u."patientId"
     from "User" u where u.id=$1 limit 1`,
    [userId],
  );
  if (user.rows.length !== 1) return null;
  const roles = await db.query<{ key: string }>(
    `select r.key from "Role" r join "UserRole" ur on ur."roleId"=r.id where ur."userId"=$1`,
    [userId],
  );
  const permissions = await db.query<{ key: string }>(
    `select distinct p.key
     from "Permission" p
     join "RolePermission" rp on rp."permissionId"=p.id
     join "UserRole" ur on ur."roleId"=rp."roleId"
     where ur."userId"=$1`,
    [userId],
  );
  const totp = await db.query<{ enabled: boolean }>(
    `select ("enabledAt" is not null) as enabled from "TotpSecret" where "userId"=$1 limit 1`,
    [userId],
  );
  return {
    user: user.rows[0],
    roles: roles.rows.map((row) => row.key),
    permissions: permissions.rows.map((row) => row.key),
    totpEnabled: totp.rows[0]?.enabled ?? false,
  };
}

export function createExpressAuthRoutes(db: DatabaseConnection, env: ExpressEnv): Router {
  const router = createRouter();

  const normalizeMobile = (mobile: string): string | null => {
    const digits = mobile.replace(/\D/g, "");
    const normalized = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
    return /^[6-9]\d{9}$/.test(normalized) ? normalized : null;
  };
  const otpHash = (mobile: string, code: string) => sha256(`${mobile}:${code}`);
  const logOtpInternalError = (event: string, error: unknown) => {
    console.error(event, { errorType: typeof error });
  };

  router.post("/auth/otp/request", asyncHandler(async (req: Request, res: Response) => {
    try {
      if (typeof req.body?.mobile !== "string") throw new ApiError("validation_failed", "A valid mobile number is required");
      const mobile = normalizeMobile(req.body.mobile);
      if (!mobile) throw new ApiError("validation_failed", "A valid Indian mobile number is required");
      const code = process.env.DEMO_OTP && /^\d{6}$/.test(process.env.DEMO_OTP) ? process.env.DEMO_OTP : "123456";
      await db.query(
        `update "PatientOtp" set "consumedAt"=now() where mobile=$1 and "consumedAt" is null`,
        [mobile],
      );
      await db.query(
        `insert into "PatientOtp" ("id","mobile","codeHash","purpose","attempts","expiresAt","ip","createdAt")
         values ($1,$2,$3,'login',0,$4,$5,now())`,
        [randomUUID(), mobile, otpHash(mobile, code), new Date(Date.now() + 5 * 60 * 1000), req.ip],
      );
      res.status(202).json({
        status: "sent",
        expiresInSeconds: 300,
        resendAfterSeconds: 0,
        ...(env.NODE_ENV === "development" ? { demoCode: code } : {}),
      });
    } catch (error) {
      if (isApiError(error)) throw error;
      logOtpInternalError("patient_otp_request_internal_error", error);
      throw new ApiError("internal_error", "Internal error");
    }
  }));

  router.post("/auth/otp/verify", asyncHandler(async (req: Request, res: Response) => {
    try {
      if (typeof req.body?.mobile !== "string" || typeof req.body?.code !== "string" || req.body.portal !== "portal_patient") {
        throw new ApiError("validation_failed", "Mobile, code and portal are required");
      }
      const mobile = normalizeMobile(req.body.mobile);
      if (!mobile || !/^\d{6}$/.test(req.body.code)) throw new ApiError("invalid_credentials", "Wrong or used code");
    const otp = await db.query<{
      id: string; codeHash: string; attempts: number; expiresAt: Date; consumedAt: Date | null;
    }>(
      `select id,"codeHash",attempts,"expiresAt","consumedAt"
       from "PatientOtp"
       where mobile=$1 and purpose='login'
       order by "createdAt" desc limit 1`,
      [mobile],
    );
    const row = otp.rows[0];
    if (!row || row.consumedAt) throw new ApiError("invalid_credentials", "Wrong or used code");
    if (new Date(row.expiresAt).getTime() <= Date.now()) throw new ApiError("otp_expired", "The code has expired. Request a new one.");
    if (row.attempts >= 5) throw new ApiError("invalid_credentials", "Wrong or used code");
    const claimed = await db.query(
      `update "PatientOtp" set attempts=attempts+1
       where id=$1 and "consumedAt" is null and attempts<5`,
      [row.id],
    );
    if (claimed.rowCount !== 1 || row.codeHash !== otpHash(mobile, req.body.code)) {
      throw new ApiError("invalid_credentials", "Wrong or used code");
    }
    const consumed = await db.query(
      `update "PatientOtp" set "consumedAt"=now() where id=$1 and "consumedAt" is null`,
      [row.id],
    );
    if (consumed.rowCount !== 1) throw new ApiError("invalid_credentials", "Wrong or used code");

    const existing = await db.query<{ id: string }>(
      `select id from "User" where mobile=$1 limit 1`,
      [mobile],
    );
    let userId = existing.rows[0]?.id;
    if (!userId) {
      const role = await db.query<{ id: string }>(`select id from "Role" where key='patient' limit 1`);
      if (!role.rows[0]) throw new ApiError("internal_error", "Patient role is not configured");
      const patient = await db.query<{ id: string }>(
        `select p.id from "Patient" p
         left join "User" u on u."patientId"=p.id
         where p.mobile=$1 and p."erasedAt" is null and u.id is null
         order by p."createdAt" asc limit 1`,
        [mobile],
      );
      const created = await db.query<{ id: string }>(
        `insert into "User" ("id","mobile","displayName","status","preferredLocale","patientId","mock","createdAt","updatedAt")
         values ($1,$2,$3,'active','te',$4,false,now(),now())
         returning id`,
        [randomUUID(), mobile, `+91 ••••••${mobile.slice(-4)}`, patient.rows[0]?.id ?? null],
      );
      userId = created.rows[0]?.id;
      if (!userId) throw new ApiError("internal_error", "Patient session could not be created");
      await db.query(
        `insert into "UserRole" ("userId","roleId","grantedAt")
         values ($1,$2,now()) on conflict ("userId","roleId") do nothing`,
        [userId, role.rows[0].id],
      );
    }

    const identity = await loadIdentity(db, userId);
    if (!identity || !identity.roles.includes("patient")) throw new ApiError("forbidden", "This account cannot sign in to this portal");
    const now = Date.now();
    const refreshToken = randomBytes(32).toString("base64url");
    const sessionId = randomUUID();
    await db.query(
      `insert into "Session" ("id","userId","portal","refreshTokenHash","expiresAt","ip","userAgent","deviceLabel","createdAt","lastSeenAt")
       values ($1,$2,'portal_patient',$3,$4,$5,$6,$7,now(),now())`,
      [sessionId, userId, sha256(refreshToken), new Date(now + REFRESH_TTL_MS), req.ip, req.headers["user-agent"] ?? null, null],
    );
    await db.query(`update "User" set "lastLoginAt"=now(),"updatedAt"=now() where id=$1`, [userId]);
    const access = signAccess(env, {
      sub: userId,
      sid: sessionId,
      portal: "portal_patient",
      roles: identity.roles,
      permissions: identity.permissions,
      iat: Math.floor(now / 1000),
      exp: Math.floor((now + ACCESS_TTL_MS) / 1000),
    });
    setCookie(res, "nmh_at_portal_patient", access, ACCESS_TTL_MS, "/");
    setCookie(res, "nmh_rt_portal_patient", refreshToken, REFRESH_TTL_MS, "/v1/auth");
    res.status(200).json({
      userId,
      displayName: identity.user!.displayName,
      portal: "portal_patient",
      roles: identity.roles,
      permissions: identity.permissions,
      preferredLocale: identity.user!.preferredLocale,
      patientId: identity.user!.patientId,
      totpEnabled: false,
      sessionId,
    });
    } catch (error) {
      if (isApiError(error)) throw error;
      logOtpInternalError("patient_otp_verify_internal_error", error);
      throw new ApiError("internal_error", "Internal error");
    }
  }));

  router.post("/auth/login", asyncHandler(async (req: Request, res: Response) => {
    const body = req.body as { identifier?: unknown; password?: unknown; portal?: unknown; totp?: unknown };
    if (
      typeof body.identifier !== "string" ||
      typeof body.password !== "string" ||
      body.identifier.trim().length < 3 ||
      body.password.length < 1 ||
      body.portal !== "portal_admin"
    ) {
      throw new ApiError("validation_failed", "Fill in the login fields");
    }
    const identifier = body.identifier.trim().toLowerCase();
    const password = body.password;
    const found = await db.query<{
      id: string;
      status: string;
      passwordHash: string | null;
      failedLoginCount: number;
      lockedUntil: Date | null;
    }>(
      `select u.id,u.status,u."passwordHash",u."failedLoginCount",u."lockedUntil"
       from "User" u
       where lower(u.email)=lower($1) or lower(u.username)=lower($1)
       limit 1`,
      [identifier],
    );
    const user = found.rows[0];
    if (!user || user.status !== "active" || !user.passwordHash) {
      await verifyAgainstDummy(password);
      if (user) {
        await db.query(
          `insert into "LoginAttempt" ("id","identifier","userId","ip","success","reason")
           values ($1,$2,$3,$4,false,$5)`,
          [randomUUID(), identifier, user.id, req.ip, user.status !== "active" ? "disabled" : "no_password"],
        );
      }
      throw new ApiError("invalid_credentials", "Wrong username or password");
    }
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      await db.query(
        `insert into "LoginAttempt" ("id","identifier","userId","ip","success","reason")
         values ($1,$2,$3,$4,false,'locked')`,
        [randomUUID(), identifier, user.id, req.ip],
      );
      throw new ApiError("account_locked", "Too many wrong tries. The account is locked for a while.");
    }
    const valid = await verifyPassword(user.passwordHash, password);
    if (!valid) {
      const failed = user.failedLoginCount + 1;
      const lock = failed >= 5;
      await db.query(
        `update "User"
         set "failedLoginCount"=$2,"lockedUntil"=$3,"updatedAt"=now()
         where id=$1`,
        [user.id, lock ? 0 : failed, lock ? new Date(Date.now() + LOCKOUT_MS) : null],
      );
      await db.query(
        `insert into "LoginAttempt" ("id","identifier","userId","ip","success","reason")
         values ($1,$2,$3,$4,false,'bad_password')`,
        [randomUUID(), identifier, user.id, req.ip],
      );
      throw lock
        ? new ApiError("account_locked", "Too many wrong tries. The account is locked for a while.")
        : new ApiError("invalid_credentials", "Wrong username or password");
    }

    const identity = await loadIdentity(db, user.id);
    if (!identity || identity.user?.status !== "active") {
      throw new ApiError("invalid_credentials", "Wrong username or password");
    }
    if (!identity.roles.some((role) => ADMIN_ROLES.has(role))) {
      throw new ApiError("forbidden", "This account cannot use the admin panel");
    }
    if (identity.totpEnabled) {
      if (typeof body.totp !== "string" || !/^\d{6}$/.test(body.totp)) {
        throw new ApiError("totp_required", "Enter the 6-digit code");
      }
      if (!env.FIELD_ENCRYPTION_KEY_ID || !env.FIELD_ENCRYPTION_KEY) {
        throw new ApiError("internal_error", "TOTP encryption is not configured");
      }
      const totp = await db.query<{ secretEnc: string }>(
        `select "secretEnc" from "TotpSecret" where "userId"=$1 and "enabledAt" is not null limit 1`,
        [user.id],
      );
      const stored = totp.rows[0];
      if (!stored) throw new ApiError("internal_error", "Enabled TOTP secret is missing");
      const cipher = new FieldCipher(env.FIELD_ENCRYPTION_KEY_ID, {
        [env.FIELD_ENCRYPTION_KEY_ID]: env.FIELD_ENCRYPTION_KEY,
      });
      const secret = base32Decode(cipher.decrypt(stored.secretEnc, `totp:${user.id}`));
      const step = verifyTotp(secret, body.totp, Date.now());
      if (step === null) return failSecondFactor(db, user, identifier, req.ip);
      const consumed = await db.query(
        `update "TotpSecret" set "lastUsedStep"=$2
         where "userId"=$1 and "enabledAt" is not null
           and ("lastUsedStep" is null or "lastUsedStep"<$2)
         returning "userId"`,
        [user.id, step.toString()],
      );
      if (consumed.rowCount !== 1) return failSecondFactor(db, user, identifier, req.ip);
    } else if (env.NODE_ENV === "development") {
      const configuredDemoCode = env.DEMO_OTP;
      const demoCode = configuredDemoCode && /^\d{6}$/.test(configuredDemoCode) ? configuredDemoCode : "123456";
      if (typeof body.totp !== "string" || !/^\d{6}$/.test(body.totp)) {
        throw new ApiError("totp_required", "Enter the 6-digit sign-in code", { demoCode });
      }
      if (body.totp !== demoCode) return failSecondFactor(db, user, identifier, req.ip);
    }

    const now = Date.now();
    const refreshToken = randomBytes(32).toString("base64url");
    const refreshHash = sha256(refreshToken);
    const sessionId = randomUUID();
    await db.query(
      `insert into "Session" ("id","userId","portal","refreshTokenHash","expiresAt","ip","userAgent","deviceLabel","createdAt","lastSeenAt")
       values ($1,$2,'portal_admin',$3,$4,$5,$6,$7,now(),now())`,
      [sessionId, user.id, refreshHash, new Date(now + REFRESH_TTL_MS), req.ip, req.headers["user-agent"] ?? null, null],
    );
    await db.query(
      `update "User" set "failedLoginCount"=0,"lockedUntil"=null,"lastLoginAt"=now(),"updatedAt"=now() where id=$1`,
      [user.id],
    );
    await db.query(
      `insert into "LoginAttempt" ("id","identifier","userId","ip","success","reason")
       values ($1,$2,$3,$4,true,null)`,
      [randomUUID(), identifier, user.id, req.ip],
    );

    const access = signAccess(env, {
      sub: user.id,
      sid: sessionId,
      portal: "portal_admin",
      roles: identity.roles,
      permissions: identity.permissions,
      iat: Math.floor(now / 1000),
      exp: Math.floor((now + ACCESS_TTL_MS) / 1000),
    });
    setCookie(res, "nmh_at_portal_admin", access, ACCESS_TTL_MS, "/");
    setCookie(res, "nmh_rt_portal_admin", refreshToken, REFRESH_TTL_MS, "/v1/auth");
    res.status(200).json({
      userId: user.id,
      displayName: identity.user!.displayName,
      portal: "portal_admin",
      roles: identity.roles,
      permissions: identity.permissions,
      preferredLocale: identity.user!.preferredLocale,
      patientId: identity.user!.patientId,
      totpEnabled: identity.totpEnabled,
      sessionId,
    });
  }));

  router.get("/auth/me", asyncHandler(async (req: Request, res: Response) => {
    const headerPortal = req.headers["x-nmh-portal"];
    const portal = headerPortal === "portal_patient" ? "portal_patient" : "portal_admin";
    const tokenName = portal === "portal_patient" ? "nmh_at_portal_patient" : "nmh_at_portal_admin";
    const payload = verifyAccess(env, cookies(req)[tokenName] ?? "");
    if (!payload) throw new ApiError("session_expired", "Session expired");
    const sessionId = String(payload.sid);
    const userId = String(payload.sub);
    const session = await db.query<{ id: string }>(
      `select id from "Session" where id=$1 and "userId"=$2 and portal=$3
       and "revokedAt" is null and "expiresAt" > now() limit 1`,
      [sessionId, userId, portal],
    );
    if (session.rows.length !== 1) throw new ApiError("session_expired", "Session expired");
    const identity = await loadIdentity(db, userId);
    if (!identity || identity.user?.status !== "active") throw new ApiError("unauthenticated", "Authentication required");
    res.status(200).json({
      userId,
      displayName: identity.user!.displayName,
      portal,
      roles: identity.roles,
      permissions: identity.permissions,
      preferredLocale: identity.user!.preferredLocale,
      patientId: identity.user!.patientId,
      totpEnabled: identity.totpEnabled,
      sessionId,
    });
  }));

  router.post("/auth/logout", asyncHandler(async (req: Request, res: Response) => {
    const parsed = cookies(req);
    const refresh = parsed.nmh_rt_portal_admin;
    if (refresh) {
      await db.query(`update "Session" set "revokedAt"=now(),"revokeReason"='logout' where "refreshTokenHash"=$1`, [sha256(refresh)]);
    } else {
      const payload = verifyAccess(env, parsed.nmh_at_portal_admin ?? "");
      if (payload?.sid) await db.query(`update "Session" set "revokedAt"=now(),"revokeReason"='logout' where id=$1`, [String(payload.sid)]);
    }
    clearCookie(res, "nmh_at_portal_admin", "/");
    clearCookie(res, "nmh_rt_portal_admin", "/v1/auth");
    res.status(200).json({ ok: true });
  }));

  router.post("/auth/refresh", asyncHandler(async (req: Request, res: Response) => {
    const refresh = cookies(req).nmh_rt_portal_admin;
    if (!refresh) throw new ApiError("session_expired", "Session expired");
    const refreshHash = sha256(refresh);
    const found = await db.query<{ id: string; userId: string; familyId: string | null }>(
      `select id,"userId","familyId" from "Session"
       where "refreshTokenHash"=$1 and "revokedAt" is null and "expiresAt" > now() limit 1`,
      [refreshHash],
    );
    if (found.rows.length !== 1) throw new ApiError("session_expired", "Session expired");
    const old = found.rows[0]!;
    const identity = await loadIdentity(db, old.userId);
    if (!identity || identity.user?.status !== "active") throw new ApiError("unauthenticated", "Authentication required");
    const now = Date.now();
    const nextRefresh = randomBytes(32).toString("base64url");
    const sessionId = randomUUID();
    await db.query(`update "Session" set "revokedAt"=now(),"revokeReason"='rotated' where id=$1`, [old.id]);
    await db.query(
      `insert into "Session" ("id","userId","portal","refreshTokenHash","rotatedFromId","familyId","expiresAt","ip","userAgent","createdAt","lastSeenAt")
       values ($1,$2,'portal_admin',$3,$4,$5,$6,$7,$8,now(),now())`,
      [sessionId, old.userId, sha256(nextRefresh), old.id, old.familyId ?? old.id, new Date(now + REFRESH_TTL_MS), req.ip, req.headers["user-agent"] ?? null],
    );
    const access = signAccess(env, {
      sub: old.userId,
      sid: sessionId,
      portal: "portal_admin",
      roles: identity.roles,
      permissions: identity.permissions,
      iat: Math.floor(now / 1000),
      exp: Math.floor((now + ACCESS_TTL_MS) / 1000),
    });
    setCookie(res, "nmh_at_portal_admin", access, ACCESS_TTL_MS, "/");
    setCookie(res, "nmh_rt_portal_admin", nextRefresh, REFRESH_TTL_MS, "/v1/auth");
    res.status(200).json({
      userId: old.userId,
      displayName: identity.user!.displayName,
      portal: "portal_admin",
      roles: identity.roles,
      permissions: identity.permissions,
      preferredLocale: identity.user!.preferredLocale,
      patientId: identity.user!.patientId,
      totpEnabled: identity.totpEnabled,
      sessionId,
    });
  }));

  router.get("/my/lab-orders", asyncHandler(async (req: Request, res: Response) => {
    const payload = verifyAccess(env, cookies(req).nmh_at_portal_patient ?? "");
    if (!payload?.sub) throw new ApiError("session_expired", "Session expired");
    const identity = await loadIdentity(db, String(payload.sub));
    if (!identity?.user?.patientId) return res.status(200).json({ items: [] });
    const result = await db.query<{
      id: string; orderNo: string; status: string; createdAt: Date;
    }>(`
      select lo.id,lo."orderNo",lo.status,lo."createdAt"
      from "LabOrder" lo
      where lo."patientId"=$1
      order by lo."createdAt" desc
      limit 100
    `, [identity.user.patientId]);
    res.status(200).json({
      items: result.rows.map((row) => ({
        id: row.id,
        orderNo: row.orderNo,
        status: row.status,
        createdAt: row.createdAt.toISOString(),
        patientName: identity.user?.displayName ?? "",
        items: [],
        reports: [],
      })),
    });
  }));

  router.get("/my/bills", asyncHandler(async (req: Request, res: Response) => {
    const payload = verifyAccess(env, cookies(req).nmh_at_portal_patient ?? "");
    if (
      typeof payload?.sub !== "string" ||
      typeof payload.sid !== "string" ||
      payload.portal !== "portal_patient"
    ) {
      throw new ApiError("session_expired", "Session expired");
    }
    const session = await db.query<{ id: string }>(
      `select id from "Session"
       where id=$1 and "userId"=$2 and portal='portal_patient'
         and "revokedAt" is null and "expiresAt">now()
       limit 1`,
      [payload.sid, payload.sub],
    );
    if (session.rows.length !== 1) throw new ApiError("session_expired", "Session expired");
    const identity = await loadIdentity(db, payload.sub);
    if (!identity || identity.user?.status !== "active") {
      throw new ApiError("unauthenticated", "Authentication required");
    }
    if (!identity.roles.includes("patient")) {
      throw new ApiError("forbidden", "Patient accounts only");
    }
    if (!identity?.user?.patientId) return res.status(200).json({ items: [] });
    const bills = await db.query<{
      id: string;
      billNo: string;
      patientId: string;
      visitId: string | null;
      storeOrderId: string | null;
      status: string;
      totalPaise: number;
      discountPaise: number;
      paidPaise: number;
      refundedPaise: number;
      createdAt: Date;
    }>(
      `select b.id,b."billNo",b."patientId",b."visitId",b."storeOrderId",b.status,
              b."totalPaise",b."discountPaise",b."paidPaise",b."refundedPaise",b."createdAt"
       from "Bill" b
       where b."patientId"=$1
          or exists (
            select 1 from "FamilyLink" fl
            where fl."ownerPatientId"=$1 and fl."memberPatientId"=b."patientId"
          )
       order by b."createdAt" desc
       limit 50`,
      [identity.user.patientId],
    );
    const billIds = bills.rows.map((bill) => bill.id);
    if (billIds.length === 0) return res.status(200).json({ items: [] });

    const [lines, payments] = await Promise.all([
      db.query<{
        id: string; billId: string; type: string; description: string; refType: string | null;
        refId: string | null; qty: number; unitPricePaise: number; gstPaise: number;
        amountPaise: number; createdAt: Date;
      }>(
        `select id,"billId",type,description,"refType","refId",qty,"unitPricePaise","gstPaise","amountPaise","createdAt"
         from "BillLine" where "billId"=any($1::text[]) order by "createdAt" asc`,
        [billIds],
      ),
      db.query<{
        id: string; billId: string; method: string; amountPaise: number; status: string;
        createdAt: Date; receiptNo: number | null;
      }>(
        `select p.id,p."billId",p.method,p."amountPaise",p.status,p."createdAt",r."receiptNo"
         from "Payment" p
         left join "Receipt" r on r."paymentId"=p.id
         where p."billId"=any($1::text[])
         order by p."createdAt" asc`,
        [billIds],
      ),
    ]);
    const paymentIds = payments.rows.map((payment) => payment.id);
    const refunds = paymentIds.length === 0
      ? { rows: [] as Array<{ id: string; paymentId: string; amountPaise: number; status: string; reason: string; createdAt: Date }> }
      : await db.query<{
        id: string; paymentId: string; amountPaise: number; status: string; reason: string; createdAt: Date;
      }>(
        `select id,"paymentId","amountPaise",status,reason,"createdAt"
         from "Refund" where "paymentId"=any($1::text[]) order by "createdAt" asc`,
        [paymentIds],
      );
    const linesByBill = new Map<string, typeof lines.rows>();
    for (const line of lines.rows) {
      const current = linesByBill.get(line.billId) ?? [];
      current.push(line);
      linesByBill.set(line.billId, current);
    }
    const refundsByPayment = new Map<string, typeof refunds.rows>();
    for (const refund of refunds.rows) {
      const current = refundsByPayment.get(refund.paymentId) ?? [];
      current.push(refund);
      refundsByPayment.set(refund.paymentId, current);
    }
    const paymentsByBill = new Map<string, typeof payments.rows>();
    for (const payment of payments.rows) {
      const current = paymentsByBill.get(payment.billId) ?? [];
      current.push(payment);
      paymentsByBill.set(payment.billId, current);
    }
    return res.status(200).json({
      items: bills.rows.map((bill) => ({
        id: bill.id,
        billNo: bill.billNo,
        patientId: bill.patientId,
        visitId: bill.visitId,
        storeOrderId: bill.storeOrderId,
        status: bill.status,
        totalPaise: bill.totalPaise,
        discountPaise: bill.discountPaise,
        paidPaise: bill.paidPaise,
        refundedPaise: bill.refundedPaise,
        duePaise: Math.max(0, bill.totalPaise - bill.discountPaise - (bill.paidPaise - bill.refundedPaise)),
        createdAt: new Date(bill.createdAt).toISOString(),
        lines: (linesByBill.get(bill.id) ?? []).map((line) => ({
          id: line.id,
          type: line.type,
          description: line.description,
          refType: line.refType,
          refId: line.refId,
          qty: line.qty,
          unitPricePaise: line.unitPricePaise,
          gstPaise: line.gstPaise,
          amountPaise: line.amountPaise,
        })),
        payments: (paymentsByBill.get(bill.id) ?? []).map((payment) => ({
          id: payment.id,
          method: payment.method,
          amountPaise: payment.amountPaise,
          status: payment.status,
          createdAt: new Date(payment.createdAt).toISOString(),
          receiptNo: payment.receiptNo,
          refunds: (refundsByPayment.get(payment.id) ?? []).map((refund) => ({
            id: refund.id,
            amountPaise: refund.amountPaise,
            status: refund.status,
            reason: refund.reason,
            createdAt: new Date(refund.createdAt).toISOString(),
          })),
        })),
      })),
    });
  }));


  return router;
}
