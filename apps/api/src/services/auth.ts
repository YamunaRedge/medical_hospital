import { randomInt } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import { canUsePortal, Portal, PORTAL_KEYS, type RoleKey } from "@nmh/contracts";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, writeAudit, type RequestMeta } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { hmacHex, randomToken, safeEqual, sha256Hex } from "../lib/crypto.ts";
import { hashPassword, needsRehash, verifyAgainstDummy, verifyPassword } from "../lib/password.ts";
import { base32Decode, base32Encode, newTotpSecret, otpauthUrl, stepAt, verifyTotp } from "../lib/totp.ts";
import { clearSessionCookies, createSession, refreshCookie, setSessionCookies } from "../plugins/auth.ts";
import { sendOtpMessage } from "./otp-sender.ts";

const rolesOf = (u: { roles: { role: { key: string } }[] }) => u.roles.map((r) => r.role.key as RoleKey);
const userInclude = { roles: { include: { role: { select: { key: true } } } }, totp: true } satisfies Prisma.UserInclude;

async function recordAttempt(deps: Deps, meta: RequestMeta, identifier: string, userId: string | null, success: boolean, reason: string | null) {
  await deps.db.loginAttempt.create({ data: { identifier: identifier.slice(0, 254), userId, ip: meta.ip, success, reason } });
}

const lockedError = (until: Date) => new ApiError("account_locked", "Too many failed attempts. The account is locked for a while.", { lockedUntil: until.toISOString() });

/**
 * Brute-force gate. Every password check for an account first claims a slot with an atomic
 * Redis INCR (window = lockout length). At most `lockoutThreshold` checks run per window, no
 * matter how many requests arrive in parallel or from how many IPs: the slot is claimed BEFORE
 * the password is compared, so racing requests cannot all slip past the lock.
 */
// The key is versioned by the lock it follows ("0" = never locked): when a lock runs out, checks
// simply start on a fresh key. Nothing is deleted while requests race, so no count is lost.
const triesKey = (deps: Deps, userId: string, gen: number) => `${deps.config.redisPrefix}login:tries:${userId}:${gen}`;
const genOf = (u: { lockedUntil: Date | null }) => u.lockedUntil?.getTime() ?? 0;

// Atomic (Lua): INCR and the TTL can never be separated by a crash, and a key without a TTL gets one.
const CLAIM_LUA = "local n = redis.call('INCR', KEYS[1]) if redis.call('PTTL', KEYS[1]) < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end return n";
// Gives a slot back, never below zero, and only while the window exists.
const RELEASE_LUA = "local v = tonumber(redis.call('GET', KEYS[1]) or '0') if v > 0 then return redis.call('DECR', KEYS[1]) end return 0";

async function claimPasswordCheck(deps: Deps, userId: string, gen: number): Promise<boolean> {
  const n = (await deps.redis.eval(CLAIM_LUA, 1, triesKey(deps, userId, gen), String(deps.config.auth.lockoutMinutes * 60_000))) as number;
  return n <= deps.config.auth.lockoutThreshold;
}

async function releasePasswordCheck(deps: Deps, userId: string, gen: number): Promise<void> {
  await deps.redis.eval(RELEASE_LUA, 1, triesKey(deps, userId, gen));
}

/** A successful sign-in and an admin unlock reset the gate (current window and the never-locked one). */
export async function clearLoginTries(deps: Deps, userId: string, lockedUntil: Date | null = null): Promise<void> {
  await deps.redis.del(triesKey(deps, userId, 0), triesKey(deps, userId, lockedUntil?.getTime() ?? 0));
}

/** Records a wrong password/TOTP for an account; locks it at the threshold. Returns the lock end, if it locked. */
async function registerFailure(deps: Deps, meta: RequestMeta, userId: string, reason: string, forceLock = false): Promise<Date | null> {
  const { lockoutThreshold: threshold, lockoutMinutes: minutes } = deps.config.auth;
  return deps.db.$transaction(async (tx) => {
    const u = await tx.user.update({ where: { id: userId }, data: { failedLoginCount: { increment: 1 } }, select: { failedLoginCount: true, lockedUntil: true } });
    await writeAudit(tx, { ...meta, actorUserId: userId }, { action: "auth.login.failed", entity: "User", entityId: userId, after: { reason, failedCount: u.failedLoginCount } });
    if (u.failedLoginCount < threshold && !forceLock) return null;
    const lockedUntil = new Date(deps.now().getTime() + minutes * 60_000);
    // Only the request that actually sets the lock audits it and emits the event.
    const set = await tx.user.updateMany({ where: { id: userId, OR: [{ lockedUntil: null }, { lockedUntil: { lte: deps.now() } }] }, data: { lockedUntil, failedLoginCount: 0 } });
    if (set.count === 1) {
      await writeAudit(tx, { ...meta, actorUserId: userId }, { action: "auth.lockout", entity: "User", entityId: userId, after: { lockedUntil: lockedUntil.toISOString(), failedCount: u.failedLoginCount } });
      await emitEvent(tx, "auth.user.locked", { type: "User", id: userId }, { userId, lockedUntil: lockedUntil.toISOString(), failedCount: u.failedLoginCount });
      return lockedUntil;
    }
    // A racing request set the lock first: report the stored end, not our own computation.
    const stored = await tx.user.findUnique({ where: { id: userId }, select: { lockedUntil: true } });
    return stored?.lockedUntil ?? lockedUntil;
  });
}

/** A failed sign-in: login attempt row + audit row; locks the account at the threshold. */
async function failLogin(deps: Deps, req: FastifyRequest, identifier: string, user: { id: string } | null, reason: string): Promise<never> {
  const meta = metaOf(req, null);
  await recordAttempt(deps, meta, identifier, user?.id ?? null, false, reason);
  if (!user) {
    await writeAudit(deps.db, meta, { action: "auth.login.failed", entity: "User", entityId: null, after: { reason } });
    throw new ApiError("invalid_credentials", "Wrong username or password");
  }
  const locked = await registerFailure(deps, meta, user.id, reason);
  if (locked) throw lockedError(locked);
  throw new ApiError("invalid_credentials", "Wrong username or password");
}

/** Refuses (423) when the account is locked or the gate has no slot left; otherwise claims a slot. */
async function gate(deps: Deps, req: FastifyRequest, identifier: string, user: { id: string; lockedUntil: Date | null }, password: string): Promise<void> {
  const refuse = async (until: Date) => {
    await verifyAgainstDummy(password); // same timing as a real check
    const meta = metaOf(req, null);
    await recordAttempt(deps, meta, identifier, user.id, false, "locked");
    await writeAudit(deps.db, { ...meta, actorUserId: user.id }, { action: "auth.login.failed", entity: "User", entityId: user.id, after: { reason: "locked" } });
    throw lockedError(until);
  };
  if (user.lockedUntil && user.lockedUntil > deps.now()) return refuse(user.lockedUntil);
  if (!(await claimPasswordCheck(deps, user.id, genOf(user)))) {
    // Out of slots: make sure the lock is recorded (it may not be yet if the racing checks are still running).
    const until = (await registerFailure(deps, metaOf(req, null), user.id, "too_many_attempts", true)) ?? new Date(deps.now().getTime() + deps.config.auth.lockoutMinutes * 60_000);
    return refuse(until);
  }
}

export async function login(deps: Deps, req: FastifyRequest, reply: FastifyReply, body: { identifier: string; password: string; portal: Portal; totp?: string }) {
  const identifier = body.identifier.trim().toLowerCase();
  const user = await deps.db.user.findFirst({ where: { OR: [{ email: identifier }, { username: identifier }] }, include: userInclude });

  if (!user || !user.passwordHash || user.status !== "active") {
    await verifyAgainstDummy(body.password);
    return failLogin(deps, req, identifier, null, user ? (user.status !== "active" ? "disabled" : "no_password") : "unknown_user");
  }
  await gate(deps, req, identifier, user, body.password);
  if (!(await verifyPassword(user.passwordHash, body.password))) return failLogin(deps, req, identifier, user, "bad_password");

  const roles = rolesOf(user);
  if (!canUsePortal(roles, body.portal)) {
    await releasePasswordCheck(deps, user.id, genOf(user)); // right password, wrong portal: not a guess
    const meta = metaOf(req, { userId: user.id, roles });
    await recordAttempt(deps, meta, identifier, user.id, false, "portal_denied");
    await writeAudit(deps.db, meta, { action: "auth.login.failed", entity: "User", entityId: user.id, after: { reason: "portal_denied", portal: body.portal } });
    throw new ApiError("forbidden", "This account cannot sign in to this portal");
  }

  let usedStep: bigint | null = null;
  if (user.totp?.enabledAt) {
    if (!body.totp) {
      // The password was right; give the slot back so asking for the code does not use up a guess.
      await releasePasswordCheck(deps, user.id, genOf(user));
      throw new ApiError("totp_required", "Enter the 6-digit code from your authenticator app");
    }
    const secret = base32Decode(deps.cipher.decrypt(user.totp.secretEnc, `totp:${user.id}`));
    usedStep = verifyTotp(secret, body.totp, deps.now().getTime());
    if (usedStep === null || (user.totp.lastUsedStep !== null && usedStep <= user.totp.lastUsedStep)) {
      return failLogin(deps, req, identifier, user, "bad_totp");
    }
  } else if (deps.config.demoOtp && body.portal === "portal_admin") {
    // DEMO build (development only, like the patient mock code): the admin portal always has a second
    // step. Without an authenticator app the code is the fixed demo code, returned with the
    // "code required" answer so the sign-in page can show it (marked MOCK). Never active in production.
    if (!body.totp) {
      await releasePasswordCheck(deps, user.id, genOf(user));
      throw new ApiError("totp_required", "Enter the 6-digit sign-in code", { demoCode: deps.config.demoOtp });
    }
    if (body.totp !== deps.config.demoOtp) return failLogin(deps, req, identifier, user, "bad_totp");
  }

  const meta = metaOf(req, { userId: user.id, roles });
  const rehash = needsRehash(user.passwordHash) ? await hashPassword(body.password) : null;
  const issued = await deps.db.$transaction(async (tx) => {
    // Conditional reset: a lock committed by a racing failure after our read is never cleared here.
    const ok = await tx.user.updateMany({
      where: { id: user.id, status: "active", OR: [{ lockedUntil: null }, { lockedUntil: { lte: deps.now() } }] },
      data: { failedLoginCount: 0, lockedUntil: null, lastLoginAt: deps.now(), ...(rehash ? { passwordHash: rehash } : {}) },
    });
    if (ok.count !== 1) throw new ApiError("account_locked", "Too many failed attempts. The account is locked for a while.");
    if (usedStep !== null) {
      // Conditional: a parallel login with the same code cannot both succeed.
      const n = await tx.totpSecret.updateMany({
        where: { userId: user.id, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: usedStep } }] },
        data: { lastUsedStep: usedStep },
      });
      if (n.count !== 1) throw new ApiError("invalid_credentials", "Wrong username or password");
    }
    const s = await createSession(tx, deps, { userId: user.id, portal: body.portal, ip: meta.ip, userAgent: meta.userAgent });
    await writeAudit(tx, meta, { action: "auth.login", entity: "Session", entityId: s.sessionId, after: { portal: body.portal, method: usedStep !== null ? "password+totp" : "password" } });
    return s;
  });
  await clearLoginTries(deps, user.id, user.lockedUntil);
  await recordAttempt(deps, meta, identifier, user.id, true, null);
  setSessionCookies(reply, deps, body.portal, issued);
  return issued.sessionId;
}
/**
 * Reuse detection: a copied refresh token was presented. Every live session of its family
 * (all rotations of the original sign-in, AND every session opened from it through SSO) is
 * revoked; the user must sign in again.
 */
async function revokeFamily(deps: Deps, req: FastifyRequest, meta: RequestMeta, s: { id: string; userId: string; familyId: string | null }): Promise<number> {
  const revoked = await deps.db.$transaction(async (tx) => {
    const family = s.familyId ?? s.id;
    const r = await tx.session.updateMany({ where: { OR: [{ familyId: family }, { id: family }], revokedAt: null }, data: { revokedAt: deps.now(), revokeReason: "reuse_detected" } });
    await writeAudit(tx, meta, { action: "auth.refresh.reuse_detected", entity: "Session", entityId: s.id, after: { revokedSessions: r.count, familyId: family } });
    await emitEvent(tx, "auth.session.reuse_detected", { type: "User", id: s.userId }, { userId: s.userId, sessionId: s.id, revokedCount: r.count });
    return r.count;
  });
  req.log.warn({ sessionId: s.id, revoked }, "refresh token reuse detected");
  return revoked;
}

/**
 * Post-commit guard against "sign-out raced a new session": a logout, device revoke, reuse
 * detection or account disable that committed while this request was creating a session for
 * the same family (READ COMMITTED does not show it the new row) is honoured here: the new
 * session is revoked at once and the request fails.
 */
const ENDING_REASONS = ["logout", "user_revoked", "reuse_detected", "user_disabled", "role_removed"];
async function guardAfterCommit(deps: Deps, reply: FastifyReply, portal: Portal, s: { sessionId: string }, familyId: string, userId: string, startedAt: Date): Promise<void> {
  const [ended, user] = await Promise.all([
    deps.db.session.findFirst({ where: { OR: [{ familyId }, { id: familyId }], id: { not: s.sessionId }, revokedAt: { gte: startedAt }, revokeReason: { in: ENDING_REASONS } }, select: { id: true } }),
    deps.db.user.findUnique({ where: { id: userId }, select: { status: true } }),
  ]);
  if (!ended && user?.status === "active") return;
  await deps.db.session.updateMany({ where: { id: s.sessionId, revokedAt: null }, data: { revokedAt: deps.now(), revokeReason: "ended_concurrently" } });
  clearSessionCookies(reply, deps, portal);
  throw new ApiError("unauthenticated", "Signed out; sign in again");
}
/** A just-rotated token presented again within 10 s, by the same browser (User-Agent) and IP, while its successor is alive. */
async function withinRefreshGrace(deps: Deps, s: { id: string; revokedAt: Date | null; revokeReason: string | null }, meta: RequestMeta): Promise<boolean> {
  if (!s.revokedAt || s.revokeReason !== "rotated" || deps.now().getTime() - s.revokedAt.getTime() > 10_000) return false;
  const successor = await deps.db.session.findUnique({ where: { rotatedFromId: s.id }, select: { revokedAt: true, userAgent: true, ip: true } });
  return Boolean(successor && !successor.revokedAt && successor.userAgent === meta.userAgent && successor.ip === meta.ip);
}

/**
 * Refresh-token rotation. Each refresh revokes the presented session ("rotated") and creates
 * its successor (same family, same absolute expiry). Presenting a token that was already
 * rotated means it was copied: the whole family is revoked (reuse detection).
 */
export async function refresh(deps: Deps, req: FastifyRequest, reply: FastifyReply, portal: Portal): Promise<string> {
  const startedAt = deps.now();
  const token = req.cookies[refreshCookie(portal)];
  if (!token) throw new ApiError("unauthenticated", "Sign in required");
  const s = await deps.db.session.findUnique({ where: { refreshTokenHash: sha256Hex(token) }, include: { user: { include: userInclude } } });
  if (!s || s.portal !== portal) {
    clearSessionCookies(reply, deps, portal);
    throw new ApiError("unauthenticated", "Sign in required");
  }
  const meta = metaOf(req, { userId: s.userId, roles: rolesOf(s.user) });
  if (s.revokedAt) {
    // Grace window: two tabs (or a retried request) refreshing at the same moment present the
    // same token. Within 10 s, from the same browser AND the same IP, while the successor is
    // alive, answer 409 ("retry with the new cookies") instead of treating it as theft.
    if (await withinRefreshGrace(deps, s, meta)) {
      throw new ApiError("conflict", "The session was just refreshed by another request; retry with the new cookies");
    }
    if (s.revokeReason === "rotated") await revokeFamily(deps, req, meta, s);
    clearSessionCookies(reply, deps, portal);
    throw new ApiError("unauthenticated", "Session ended; sign in again");
  }
  if (s.expiresAt <= deps.now()) {
    clearSessionCookies(reply, deps, portal);
    throw new ApiError("session_expired", "Session expired; sign in again");
  }
  // Disabled account, or the account lost the role that admits it to this portal: no new session.
  if (s.user.status !== "active" || !canUsePortal(rolesOf(s.user), portal)) {
    clearSessionCookies(reply, deps, portal);
    throw new ApiError("unauthenticated", "Sign in required");
  }
  const issued = await deps.db.$transaction(async (tx) => {
    // Conditional revoke: two parallel refreshes with one token cannot both rotate it.
    const n = await tx.session.updateMany({ where: { id: s.id, revokedAt: null }, data: { revokedAt: deps.now(), revokeReason: "rotated" } });
    // Lost the race to a parallel refresh of the same token (another tab): not theft, retry.
    if (n.count !== 1) throw new ApiError("conflict", "The session was just refreshed by another request; retry with the new cookies");
    const next = await createSession(tx, deps, { userId: s.userId, portal, ip: meta.ip, userAgent: meta.userAgent, rotatedFromId: s.id, expiresAt: s.expiresAt, familyId: s.familyId ?? s.id });
    await writeAudit(tx, meta, { action: "auth.refresh", entity: "Session", entityId: next.sessionId, after: { rotatedFrom: s.id } });
    return next;
  });
  await guardAfterCommit(deps, reply, portal, issued, s.familyId ?? s.id, s.userId, startedAt);
  setSessionCookies(reply, deps, portal, issued);
  return issued.sessionId;
}
/** Live sessions of the same family (one sign-in: its rotations and its SSO/exchange offspring). */
async function familyOf(deps: Deps, sessionId: string): Promise<string> {
  const s = await deps.db.session.findUnique({ where: { id: sessionId }, select: { familyId: true } });
  return s?.familyId ?? sessionId;
}

/**
 * Sign out = the whole family: every portal this browser reached from the same sign-in
 * (through SSO or exchange). Otherwise a sibling portal's live session would SSO straight back
 * in. Every portal's cookies are cleared too.
 */
export async function logout(deps: Deps, req: FastifyRequest, reply: FastifyReply, auth: AuthContext) {
  const family = await familyOf(deps, auth.sessionId);
  // Every portal cookie is cleared below, so every session behind them ends too (even another sign-in).
  const presented = Object.entries(req.cookies).filter(([n, v]) => n.startsWith("nmh_rt_") && typeof v === "string").map(([, v]) => sha256Hex(v as string));
  await deps.db.$transaction(async (tx) => {
    await tx.session.updateMany({ where: { refreshTokenHash: { in: presented }, revokedAt: null }, data: { revokedAt: deps.now(), revokeReason: "logout" } });
    const r = await tx.session.updateMany({ where: { userId: auth.userId, OR: [{ familyId: family }, { id: family }, { id: auth.sessionId }], revokedAt: null }, data: { revokedAt: deps.now(), revokeReason: "logout" } });
    await writeAudit(tx, metaOf(req), { action: "auth.logout", entity: "Session", entityId: auth.sessionId, after: { familyId: family, sessionsRevoked: r.count } });
  });
  for (const p of PORTAL_KEYS) clearSessionCookies(reply, deps, p);
}

// ------------------------------------------------------------------ patient OTP

const otpHash = (deps: Deps, mobile: string, code: string) => hmacHex(deps.keys.otp, `${mobile}:${code}`);

/** Uniform 000000..999999 from the CSPRNG. */
const sixDigits = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");

export async function requestOtp(deps: Deps, req: FastifyRequest, mobile: string) {
  const { otpResendSec, otpMaxPerWindow, otpWindowSec, otpTtlSec } = deps.config.auth;
  const p = deps.config.redisPrefix;
  // DEMO build (development only): a fixed mock code and no per-mobile waits, so the demo never stalls.
  const demo = deps.config.demoOtp;
  if (!demo) {
    // Per-mobile limits (per-IP limits come from the route's rate limit).
    const fresh = await deps.redis.set(`${p}otp:resend:${mobile}`, "1", "EX", otpResendSec, "NX");
    if (fresh !== "OK") throw new ApiError("rate_limited", "Please wait before requesting another code", { retryAfterSeconds: otpResendSec });
    const count = await deps.redis.incr(`${p}otp:count:${mobile}`);
    if (count === 1) await deps.redis.expire(`${p}otp:count:${mobile}`, otpWindowSec);
    if (count > otpMaxPerWindow) throw new ApiError("rate_limited", "Too many codes requested. Try again later.", { retryAfterSeconds: otpWindowSec });
  }

  const code = demo ?? sixDigits();
  const meta = metaOf(req, null);
  const otp = await deps.db.$transaction(async (tx) => {
    // Only the newest code is valid.
    await tx.patientOtp.updateMany({ where: { mobile, consumedAt: null }, data: { consumedAt: deps.now() } });
    const row = await tx.patientOtp.create({
      data: { mobile, codeHash: otpHash(deps, mobile, code), expiresAt: new Date(deps.now().getTime() + otpTtlSec * 1000), ip: meta.ip },
      select: { id: true },
    });
    await writeAudit(tx, meta, { action: "auth.otp.requested", entity: "PatientOtp", entityId: row.id, after: { mobileLast4: mobile.slice(-4) } });
    return row;
  });
  // Sent synchronously and never queued: a queued message would have to store the code.
  await sendOtpMessage(deps, { mobile, code, minutes: Math.round(otpTtlSec / 60), otpId: otp.id });
  return { status: "sent" as const, expiresInSeconds: otpTtlSec, resendAfterSeconds: demo ? 0 : otpResendSec, ...(demo ? { demoCode: demo } : {}) };
}

export async function verifyOtp(deps: Deps, req: FastifyRequest, reply: FastifyReply, body: { mobile: string; code: string; portal: Portal }) {
  if (!canUsePortal(["patient"], body.portal)) throw new ApiError("forbidden", "Mobile sign-in is for the patient portal and the website");
  const meta = metaOf(req, null);
  const otp = await deps.db.patientOtp.findFirst({ where: { mobile: body.mobile, purpose: "login" }, orderBy: { createdAt: "desc" } });
  const fail = async (reason: string, code: "invalid_credentials" | "otp_expired" = "invalid_credentials") => {
    await recordAttempt(deps, meta, `mobile:${body.mobile.slice(-4)}`, null, false, reason);
    await writeAudit(deps.db, meta, { action: "auth.otp.failed", entity: "PatientOtp", entityId: otp?.id ?? null, after: { reason, mobileLast4: body.mobile.slice(-4) } });
    throw new ApiError(code, code === "otp_expired" ? "The code has expired. Request a new one." : "Wrong or used code");
  };
  if (!otp) return fail("no_code");
  if (otp.consumedAt) return fail("already_used");
  if (otp.expiresAt <= deps.now()) return fail("expired", "otp_expired");
  // Claim one of the code's attempts BEFORE comparing (conditional, atomic): however many
  // requests race, one code is compared at most otpMaxAttempts times. Then it is burnt.
  const claim = await deps.db.patientOtp.updateMany({
    where: { id: otp.id, consumedAt: null, attempts: { lt: deps.config.auth.otpMaxAttempts } },
    data: { attempts: { increment: 1 } },
  });
  if (claim.count !== 1) return fail("too_many_attempts");
  if (!safeEqual(otp.codeHash, otpHash(deps, body.mobile, body.code))) return fail("bad_code");

  const issued = await deps.db.$transaction(async (tx) => {
    // Conditional consume: the same code cannot sign in twice, even in parallel.
    const c = await tx.patientOtp.updateMany({ where: { id: otp.id, consumedAt: null }, data: { consumedAt: deps.now() } });
    if (c.count !== 1) throw new ApiError("invalid_credentials", "Wrong or used code");
    let user = await tx.user.findUnique({ where: { mobile: body.mobile }, include: userInclude });
    if (user && user.status !== "active") throw new ApiError("forbidden", "This account is disabled");
    if (!user) {
      const role = await tx.role.findUniqueOrThrow({ where: { key: "patient" } });
      // Link the oldest matching patient record that no other account owns (family members share mobiles).
      const patient = await tx.patient.findFirst({ where: { mobile: body.mobile, erasedAt: null, user: null }, orderBy: { createdAt: "asc" }, select: { id: true } });
      user = await tx.user.create({
        data: { mobile: body.mobile, displayName: `+91 ••••••${body.mobile.slice(-4)}`, patientId: patient?.id ?? null, roles: { create: { roleId: role.id } } },
        include: userInclude,
      });
      await writeAudit(tx, { ...meta, actorUserId: user.id }, { action: "user.create", entity: "User", entityId: user.id, after: { via: "mobile_otp", roles: ["patient"], linkedPatient: Boolean(patient) } });
      await emitEvent(tx, "user.created", { type: "User", id: user.id }, { userId: user.id, roles: ["patient"] });
    }
    if (!canUsePortal(rolesOf(user), body.portal)) throw new ApiError("forbidden", "This account cannot sign in to this portal");
    const m = { ...meta, actorUserId: user.id, actorRole: "patient" };
    await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: deps.now() } });
    const s = await createSession(tx, deps, { userId: user.id, portal: body.portal, ip: meta.ip, userAgent: meta.userAgent });
    await writeAudit(tx, m, { action: "auth.login", entity: "Session", entityId: s.sessionId, after: { portal: body.portal, method: "mobile_otp" } });
    return { s, userId: user.id };
  });
  await recordAttempt(deps, meta, `mobile:${body.mobile.slice(-4)}`, issued.userId, true, null);
  setSessionCookies(reply, deps, body.portal, issued.s);
  return issued.s.sessionId;
}

// ------------------------------------------------------------------ portal switching (dev SSO)

export async function switchPortal(deps: Deps, req: FastifyRequest, auth: AuthContext, targetPortal: Portal) {
  if (!canUsePortal(auth.roles, targetPortal)) throw new ApiError("forbidden", "Your account cannot use that portal");
  if (targetPortal === auth.portal) throw new ApiError("bad_request", "You are already signed in to this portal");
  const code = randomToken(32);
  const expiresAt = new Date(deps.now().getTime() + deps.config.auth.exchangeTtlSec * 1000);
  await deps.db.$transaction(async (tx) => {
    const row = await tx.authExchangeCode.create({ data: { codeHash: sha256Hex(code), userId: auth.userId, targetPortal, expiresAt, sourceSessionId: auth.sessionId }, select: { id: true } });
    await writeAudit(tx, metaOf(req), { action: "auth.switch_portal", entity: "AuthExchangeCode", entityId: row.id, after: { from: auth.portal, to: targetPortal } });
  });
  return { code, targetPortal, expiresAt };
}

export async function exchange(deps: Deps, req: FastifyRequest, reply: FastifyReply, code: string): Promise<{ sessionId: string; portal: Portal }> {
  const startedAt = deps.now();
  const row = await deps.db.authExchangeCode.findUnique({ where: { codeHash: sha256Hex(code) }, include: { user: { include: userInclude } } });
  if (!row || row.usedAt || row.expiresAt <= deps.now() || row.user.status !== "active") throw new ApiError("invalid_credentials", "Invalid or expired code");
  const portal = row.targetPortal as Portal;
  if (!canUsePortal(rolesOf(row.user), portal)) throw new ApiError("forbidden", "Your account cannot use that portal");
  const meta = metaOf(req, { userId: row.userId, roles: rolesOf(row.user) });
  // The exchanged session belongs to the requesting session's family and keeps its absolute
  // expiry: a code can move a sign-in to another portal, never extend or launder it.
  const source = row.sourceSessionId ? await deps.db.session.findUnique({ where: { id: row.sourceSessionId } }) : null;
  if (!source || source.userId !== row.userId || source.revokedAt || source.expiresAt <= deps.now() || source.portal === portal) {
    throw new ApiError("invalid_credentials", "Invalid or expired code");
  }
  const s = await deps.db.$transaction(async (tx) => {
    const used = await tx.authExchangeCode.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: deps.now() } });
    if (used.count !== 1) throw new ApiError("invalid_credentials", "Invalid or expired code");
    const issued = await createSession(tx, deps, { userId: row.userId, portal, ip: meta.ip, userAgent: meta.userAgent, expiresAt: source.expiresAt, familyId: source.familyId ?? source.id });
    await writeAudit(tx, meta, { action: "auth.login", entity: "Session", entityId: issued.sessionId, after: { portal, method: "exchange" } });
    return issued;
  });
  await guardAfterCommit(deps, reply, portal, s, source.familyId ?? source.id, row.userId, startedAt);
  setSessionCookies(reply, deps, portal, s);
  return { sessionId: s.sessionId, portal };
}

/**
 * Single sign-on across portals. Production sets COOKIE_DOMAIN, so the refresh cookies of every
 * portal the browser signed in to reach the API. Dev gets the same effect because every portal
 * talks to the one API host. A portal without its own session calls POST /v1/auth/sso: a live
 * session of the same browser on another portal opens one here, if the account's roles allow it.
 *  - Only well-formed nmh_rt_<portal> cookies count, and the session must really belong to that
 *    portal (a cookie planted under another name is ignored).
 *  - The new session joins the source's family and keeps the source's ABSOLUTE expiry, so SSO
 *    can never extend a sign-in, and reuse detection revokes SSO-made sessions too.
 *  - A copied (already rotated) refresh token presented here triggers reuse detection.
 *  - A session this portal already had in this browser is revoked (replaced).
 */
export async function sso(deps: Deps, req: FastifyRequest, reply: FastifyReply, target: Portal): Promise<string> {
  const startedAt = deps.now();
  const meta0 = metaOf(req, null);
  const fail = async (reason: string, userId: string | null = null): Promise<never> => {
    await writeAudit(deps.db, { ...meta0, actorUserId: userId }, { action: "auth.login.failed", entity: "User", entityId: userId, after: { reason, portal: target, method: "sso" } });
    throw new ApiError("unauthenticated", "Sign in required");
  };
  const byHash = new Map<string, Portal>();
  for (const [name, v] of Object.entries(req.cookies)) {
    if (!name.startsWith("nmh_rt_") || typeof v !== "string" || v.length < 20) continue;
    const p = Portal.safeParse(name.slice("nmh_rt_".length));
    if (p.success && p.data !== target) byHash.set(sha256Hex(v), p.data);
  }
  if (byHash.size === 0) return fail("no_source_cookie");
  const found = await deps.db.session.findMany({ where: { refreshTokenHash: { in: [...byHash.keys()] } }, include: { user: { include: userInclude } } });
  const genuine = found.filter((s) => byHash.get(s.refreshTokenHash) === s.portal);
  const copied = genuine.find((s) => s.revokedAt && s.revokeReason === "rotated");
  if (copied && (await withinRefreshGrace(deps, copied, meta0))) {
    // A refresh on the other portal just rotated this cookie (same browser, same IP): retry.
    throw new ApiError("conflict", "Another portal just refreshed its session; retry");
  }
  if (copied) {
    await revokeFamily(deps, req, metaOf(req, { userId: copied.userId, roles: rolesOf(copied.user) }), copied);
    return fail("reused_refresh_token", copied.userId);
  }
  const source = genuine
    .filter((s) => !s.revokedAt && s.expiresAt > deps.now() && s.user.status === "active")
    .sort((a, b) => b.lastSeenAt.getTime() - a.lastSeenAt.getTime())[0];
  if (!source) return fail("no_live_source_session", genuine[0]?.userId ?? null);
  const roles = rolesOf(source.user);
  const meta = metaOf(req, { userId: source.userId, roles });
  if (!canUsePortal(roles, target)) {
    await writeAudit(deps.db, meta, { action: "auth.login.failed", entity: "User", entityId: source.userId, after: { reason: "portal_denied", portal: target, method: "sso" } });
    throw new ApiError("forbidden", "Your account cannot use this portal");
  }
  const existing = req.cookies[refreshCookie(target)];
  if (existing) {
    // This browser already holds a session for this portal. If it is someone else's, a cookie
    // planted from a sibling subdomain must not switch the victim into another account.
    const current = await deps.db.session.findUnique({ where: { refreshTokenHash: sha256Hex(existing) }, select: { userId: true, revokedAt: true, expiresAt: true } });
    if (current && !current.revokedAt && current.expiresAt > deps.now() && current.userId !== source.userId) {
      await writeAudit(deps.db, meta, { action: "auth.login.failed", entity: "User", entityId: source.userId, after: { reason: "other_user_session_present", portal: target, method: "sso" } });
      throw new ApiError("conflict", "Another account is signed in here; sign out first");
    }
  }
  const s = await deps.db.$transaction(async (tx) => {
    if (existing) {
      await tx.session.updateMany({ where: { refreshTokenHash: sha256Hex(existing), portal: target, revokedAt: null }, data: { revokedAt: deps.now(), revokeReason: "replaced_by_sso" } });
    }
    const issued = await createSession(tx, deps, { userId: source.userId, portal: target, ip: meta.ip, userAgent: meta.userAgent, expiresAt: source.expiresAt, familyId: source.familyId ?? source.id });
    await writeAudit(tx, meta, { action: "auth.login", entity: "Session", entityId: issued.sessionId, after: { portal: target, method: "sso", fromPortal: source.portal, fromSession: source.id } });
    return issued;
  });
  await guardAfterCommit(deps, reply, target, s, source.familyId ?? source.id, source.userId, startedAt);
  setSessionCookies(reply, deps, target, s);
  return s.sessionId;
}
// ------------------------------------------------------------------ TOTP

export async function totpSetup(deps: Deps, req: FastifyRequest, auth: AuthContext) {
  if (auth.roles.includes("patient")) throw new ApiError("forbidden", "Two-factor sign-in is for staff accounts");
  const existing = await deps.db.totpSecret.findUnique({ where: { userId: auth.userId } });
  if (existing?.enabledAt) throw new ApiError("conflict", "Two-factor sign-in is already on; turn it off first");
  const secret = newTotpSecret();
  const b32 = base32Encode(secret);
  const enc = deps.cipher.encrypt(b32, `totp:${auth.userId}`);
  await deps.db.$transaction(async (tx) => {
    await tx.totpSecret.upsert({ where: { userId: auth.userId }, create: { userId: auth.userId, secretEnc: enc, keyId: deps.cipher.keyId }, update: { secretEnc: enc, keyId: deps.cipher.keyId, enabledAt: null, lastUsedStep: null } });
    await writeAudit(tx, metaOf(req), { action: "auth.2fa.setup", entity: "User", entityId: auth.userId });
  });
  const user = await deps.db.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { email: true, username: true } });
  return { otpauthUrl: otpauthUrl(secret, user.email ?? user.username ?? auth.userId), secret: b32 };
}

async function checkTotp(deps: Deps, userId: string, code: string): Promise<bigint> {
  const t = await deps.db.totpSecret.findUnique({ where: { userId } });
  if (!t) throw new ApiError("conflict", "Set up two-factor sign-in first");
  const step = verifyTotp(base32Decode(deps.cipher.decrypt(t.secretEnc, `totp:${userId}`)), code, deps.now().getTime());
  if (step === null || (t.lastUsedStep !== null && step <= t.lastUsedStep)) throw new ApiError("invalid_credentials", "Wrong code");
  return step;
}

export async function totpEnable(deps: Deps, req: FastifyRequest, auth: AuthContext, code: string) {
  const step = await checkTotp(deps, auth.userId, code);
  await deps.db.$transaction(async (tx) => {
    // Conditional, like login: the same code cannot be spent twice in parallel.
    const n = await tx.totpSecret.updateMany({ where: { userId: auth.userId, OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }] }, data: { enabledAt: deps.now(), lastUsedStep: step } });
    if (n.count !== 1) throw new ApiError("invalid_credentials", "Wrong code");
    await writeAudit(tx, metaOf(req), { action: "auth.2fa.enable", entity: "User", entityId: auth.userId });
  });
}

export async function totpDisable(deps: Deps, req: FastifyRequest, auth: AuthContext, code: string) {
  await checkTotp(deps, auth.userId, code);
  await deps.db.$transaction(async (tx) => {
    await tx.totpSecret.delete({ where: { userId: auth.userId } });
    await writeAudit(tx, metaOf(req), { action: "auth.2fa.disable", entity: "User", entityId: auth.userId });
  });
}

export const currentTotpStep = (deps: Deps) => stepAt(deps.now().getTime());

// ------------------------------------------------------------------ password, sessions

export async function changePassword(deps: Deps, req: FastifyRequest, auth: AuthContext, current: string, next: string) {
  const user = await deps.db.user.findUniqueOrThrow({ where: { id: auth.userId } });
  if (!user.passwordHash) throw new ApiError("conflict", "This account has no password");
  // Same brute-force gate as sign-in: a stolen session cannot be used to guess the password.
  await gate(deps, req, user.username ?? user.email ?? user.id, user, current);
  if (!(await verifyPassword(user.passwordHash, current))) {
    const locked = await registerFailure(deps, metaOf(req), user.id, "bad_current_password");
    if (locked) throw lockedError(locked);
    throw new ApiError("invalid_credentials", "Current password is wrong");
  }
  await clearLoginTries(deps, user.id, user.lockedUntil);
  const hashed = await hashPassword(next);
  await deps.db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: auth.userId }, data: { passwordHash: hashed, failedLoginCount: 0 } });
    // Every other device must sign in again with the new password.
    const r = await tx.session.updateMany({ where: { userId: auth.userId, revokedAt: null, id: { not: auth.sessionId } }, data: { revokedAt: deps.now(), revokeReason: "password_changed" } });
    await writeAudit(tx, metaOf(req), { action: "auth.password.change", entity: "User", entityId: auth.userId, after: { otherSessionsRevoked: r.count } });
    await emitEvent(tx, "auth.password.changed", { type: "User", id: auth.userId }, { userId: auth.userId });
  });
}

export async function listSessions(deps: Deps, auth: AuthContext) {
  const rows = await deps.db.session.findMany({
    where: { userId: auth.userId, revokedAt: null, expiresAt: { gt: deps.now() } },
    orderBy: { lastSeenAt: "desc" },
    take: 50,
  });
  return rows.map((s) => ({
    id: s.id,
    portal: s.portal as Portal,
    deviceLabel: s.deviceLabel,
    userAgent: s.userAgent,
    ip: s.ip,
    createdAt: s.createdAt.toISOString(),
    lastSeenAt: s.lastSeenAt.toISOString(),
    expiresAt: s.expiresAt.toISOString(),
    current: s.id === auth.sessionId,
  }));
}

/** Revokes one of the CALLER's sessions. Someone else's session id is "not found" (no IDOR oracle). */
export async function revokeSession(deps: Deps, req: FastifyRequest, auth: AuthContext, sessionId: string) {
  await deps.db.$transaction(async (tx) => {
    const target = await tx.session.findFirst({ where: { id: sessionId, userId: auth.userId, revokedAt: null }, select: { id: true, familyId: true } });
    if (!target) throw new ApiError("not_found", "Session not found");
    // "Sign out this device" ends every portal that device reached from the same sign-in.
    const family = target.familyId ?? target.id;
    const r = await tx.session.updateMany({ where: { userId: auth.userId, OR: [{ familyId: family }, { id: family }, { id: target.id }], revokedAt: null }, data: { revokedAt: deps.now(), revokeReason: "user_revoked" } });
    await writeAudit(tx, metaOf(req), { action: "auth.session.revoke", entity: "Session", entityId: sessionId, after: { familyId: family, sessionsRevoked: r.count } });
  });
}

export function meOf(auth: AuthContext) {
  return {
    userId: auth.userId,
    displayName: auth.displayName,
    portal: auth.portal,
    roles: [...auth.roles].sort(),
    permissions: [...auth.permissions].sort(),
    preferredLocale: auth.preferredLocale,
    patientId: auth.patientId,
    totpEnabled: auth.totpEnabled,
    sessionId: auth.sessionId,
  };
}
