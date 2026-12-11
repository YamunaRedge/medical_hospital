import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { base32Decode, totpAt } from "../src/lib/totp.ts";
import { Harness } from "./harness.ts";

const h = new Harness("auth");
beforeAll(async () => {
  await h.start();
});
afterAll(async () => {
  h.checkLogs();
  await h.stop();
});

const STAFF_PORTAL = "portal_reception" as const;

describe("staff password login", () => {
  it("signs in, sets httpOnly per-portal cookies, returns roles and permissions, writes audit + attempt rows", async () => {
    const u = await h.createStaff(["reception"]);
    const c = h.client(STAFF_PORTAL);
    const r = await c.post("/v1/auth/login", { identifier: u.username, password: u.password, portal: STAFF_PORTAL });
    expect(r.statusCode).toBe(200);
    const me = r.json<{ roles: string[]; permissions: string[]; portal: string }>();
    expect(me).toMatchObject({ roles: ["reception"], portal: STAFF_PORTAL });
    expect(me.permissions).toContain("appointment.checkin");
    const setCookie = String(r.headers["set-cookie"]);
    expect(setCookie).toMatch(/nmh_at_portal_reception=[^;]+;.*HttpOnly/i);
    expect(setCookie).toMatch(/nmh_rt_portal_reception=[^;]+;.*Path=\/v1\/auth/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    expect((await c.get("/v1/auth/me")).statusCode).toBe(200);
    const audit = await h.auditRows({ action: "auth.login", actorUserId: u.id });
    expect(audit).toHaveLength(1);
    expect(audit[0]!.ip).toBe(c.ip);
    expect(await h.db.loginAttempt.count({ where: { userId: u.id, success: true } })).toBe(1);
  });

  it("works with the email address too (case-insensitive)", async () => {
    const u = await h.createStaff(["doctor"]);
    const r = await h.client("portal_doctor").post("/v1/auth/login", { identifier: u.email.toUpperCase(), password: u.password, portal: "portal_doctor" });
    expect(r.statusCode).toBe(200);
  });

  it("wrong password: 401 invalid_credentials, audit auth.login.failed, failed attempt recorded", async () => {
    const u = await h.createStaff(["billing"]);
    const r = await h.client("portal_billing").post("/v1/auth/login", { identifier: u.username, password: h.secret("definitely-wrong-123"), portal: "portal_billing" });
    expect(r.statusCode).toBe(401);
    expect(r.json()).toMatchObject({ code: "invalid_credentials" });
    expect(r.json().requestId).toBeTruthy();
    expect(await h.auditRows({ action: "auth.login.failed", entityId: u.id })).toHaveLength(1);
    expect(await h.db.loginAttempt.count({ where: { userId: u.id, success: false } })).toBe(1);
  });

  it("unknown user gets the same answer as a wrong password (no account enumeration)", async () => {
    const r = await h.client(STAFF_PORTAL).post("/v1/auth/login", { identifier: `nobody-${h.tag}`, password: "whatever-123", portal: STAFF_PORTAL });
    expect(r.statusCode).toBe(401);
    expect(r.json()).toMatchObject({ code: "invalid_credentials", message: "Wrong username or password" });
  });

  it("lockout after 5 failures: 423 even with the right password, audit auth.lockout, auth.user.locked outbox event", async () => {
    const u = await h.createStaff(["lab"]);
    const c = h.client("portal_lab");
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) statuses.push((await c.post("/v1/auth/login", { identifier: u.username, password: `wrong-${i}-xx`, portal: "portal_lab" })).statusCode);
    expect(statuses).toEqual([401, 401, 401, 401, 423]);
    const right = await c.post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_lab" });
    expect(right.statusCode).toBe(423);
    expect(right.json()).toMatchObject({ code: "account_locked" });
    expect(await h.auditRows({ action: "auth.lockout", entityId: u.id })).toHaveLength(1);
    const ev = await h.db.outboxEvent.findMany({ where: { type: "auth.user.locked", aggregateId: u.id } });
    expect(ev).toHaveLength(1);
    expect(JSON.stringify(ev[0]!.payload)).not.toContain(u.password);
    // after the lock window the right password works again
    h.clock.offsetMs = 16 * 60_000;
    try {
      expect((await c.post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_lab" })).statusCode).toBe(200);
    } finally {
      h.clock.offsetMs = 0;
    }
  });

  it("disabled account cannot sign in", async () => {
    const u = await h.createStaff(["reception"], { status: "disabled" });
    const r = await h.client(STAFF_PORTAL).post("/v1/auth/login", { identifier: u.username, password: u.password, portal: STAFF_PORTAL });
    expect(r.statusCode).toBe(401);
  });

  it("a role cannot sign in to another role's portal (403, audited)", async () => {
    const u = await h.createStaff(["pharmacist"]);
    const r = await h.client("portal_billing").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_billing" });
    expect(r.statusCode).toBe(403);
    const rows = await h.auditRows({ action: "auth.login.failed", entityId: u.id });
    expect(rows.map((a) => (a.after as { reason: string }).reason)).toContain("portal_denied");
  });

  it("rejects unknown body fields (no mass assignment)", async () => {
    const u = await h.createStaff(["reception"]);
    const r = await h.client(STAFF_PORTAL).post("/v1/auth/login", { identifier: u.username, password: u.password, portal: STAFF_PORTAL, roles: ["super_admin"] });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toMatchObject({ code: "validation_failed" });
  });
});

describe("sessions: expiry, refresh rotation, reuse detection, logout, devices", () => {
  it("expired access cookie: 401 session_expired; refresh issues a new one", async () => {
    const u = await h.createStaff(["doctor"]);
    const c = await h.login(u, "portal_doctor");
    h.clock.offsetMs = 16 * 60_000; // access tokens live 15 minutes
    try {
      const r = await c.get("/v1/auth/me");
      expect(r.statusCode).toBe(401);
      expect(r.json()).toMatchObject({ code: "session_expired" });
      expect((await c.post("/v1/auth/refresh")).statusCode).toBe(200);
      expect((await c.get("/v1/auth/me")).statusCode).toBe(200);
    } finally {
      h.clock.offsetMs = 0;
    }
  });

  it("expired session (refresh lifetime over): refresh is 401 session_expired", async () => {
    const u = await h.createStaff(["doctor"]);
    const c = await h.login(u, "portal_doctor");
    h.clock.offsetMs = 31 * 24 * 3600_000;
    try {
      const r = await c.post("/v1/auth/refresh");
      expect(r.statusCode).toBe(401);
      expect(r.json()).toMatchObject({ code: "session_expired" });
    } finally {
      h.clock.offsetMs = 0;
    }
  });

  it("refresh rotates; replaying an old refresh token revokes the whole chain", async () => {
    const u = await h.createStaff(["lab"]);
    const c = await h.login(u, "portal_lab");
    const stolen = c.jar.get("nmh_rt_portal_lab")!.value;
    expect((await c.post("/v1/auth/refresh")).statusCode).toBe(200);
    const rotated = c.jar.get("nmh_rt_portal_lab")!.value;
    expect(rotated).not.toBe(stolen);
    // the attacker replays the old token
    const attacker = h.client("portal_lab");
    attacker.jar.set("nmh_rt_portal_lab", { value: stolen, path: "/v1/auth" });
    // a different client (not the same browser within the 10 s grace window)
    expect((await attacker.post("/v1/auth/refresh", {}, { "user-agent": "curl/8.0" })).statusCode).toBe(401);
    // the legitimate chain is now dead too
    expect((await c.get("/v1/auth/me")).statusCode).toBe(401);
    expect((await c.post("/v1/auth/refresh")).statusCode).toBe(401);
    expect(await h.auditRows({ action: "auth.refresh.reuse_detected", actorUserId: u.id })).toHaveLength(1);
    expect(await h.db.outboxEvent.count({ where: { type: "auth.session.reuse_detected", aggregateId: u.id } })).toBe(1);
  });

  it("a session cookie only works for its own portal", async () => {
    const u = await h.createStaff(["reception"]);
    const c = await h.login(u, STAFF_PORTAL);
    const r = await h.app.inject({ method: "GET", url: "/v1/auth/me", headers: { "x-nmh-portal": "portal_admin", cookie: `nmh_at_portal_admin=${c.jar.get("nmh_at_portal_reception")!.value}` } });
    expect(r.statusCode).toBe(401);
  });

  it("a tampered access cookie is rejected", async () => {
    const u = await h.createStaff(["reception"]);
    const c = await h.login(u, STAFF_PORTAL);
    const v = c.jar.get("nmh_at_portal_reception")!.value;
    c.jar.set("nmh_at_portal_reception", { value: `${v.slice(0, -2)}AA`, path: "/" });
    expect((await c.get("/v1/auth/me")).statusCode).toBe(401);
  });

  it("logout revokes the session and clears cookies", async () => {
    const u = await h.createStaff(["billing"]);
    const c = await h.login(u, "portal_billing");
    const access = c.jar.get("nmh_at_portal_billing")!.value;
    expect((await c.post("/v1/auth/logout")).statusCode).toBe(200);
    expect(c.jar.has("nmh_at_portal_billing")).toBe(false);
    const replay = await h.app.inject({ method: "GET", url: "/v1/auth/me", headers: { "x-nmh-portal": "portal_billing", cookie: `nmh_at_portal_billing=${access}` } });
    expect(replay.statusCode).toBe(401);
  });

  it("device list shows my sessions; I can revoke mine but not someone else's (IDOR -> 404)", async () => {
    const a = await h.createStaff(["doctor"]);
    const b = await h.createStaff(["doctor"]);
    const a1 = await h.login(a, "portal_doctor");
    const a2 = await h.login(a, "portal_doctor");
    const b1 = await h.login(b, "portal_doctor");
    const list = (await a1.get("/v1/auth/sessions")).json<{ items: { id: string; current: boolean; deviceLabel: string }[] }>();
    expect(list.items).toHaveLength(2);
    expect(list.items.filter((s) => s.current)).toHaveLength(1);
    expect(list.items[0]!.deviceLabel).toBe("Chrome on Windows");
    const bSession = (await b1.get("/v1/auth/sessions")).json<{ items: { id: string }[] }>().items[0]!.id;
    const idor = await a1.delete(`/v1/auth/sessions/${bSession}`);
    expect(idor.statusCode).toBe(404);
    expect((await b1.get("/v1/auth/me")).statusCode).toBe(200);
    const other = list.items.find((s) => !s.current)!.id;
    expect((await a1.delete(`/v1/auth/sessions/${other}`)).statusCode).toBe(200);
    expect((await a2.get("/v1/auth/me")).statusCode).toBe(401);
  });

  it("signed-out requests get 401 unauthenticated", async () => {
    const r = await h.client(STAFF_PORTAL).get("/v1/auth/me");
    expect(r.statusCode).toBe(401);
    expect(r.json()).toMatchObject({ code: "unauthenticated" });
  });
});

describe("CSRF", () => {
  it("refuses unsafe requests from a foreign Origin, allows configured ones", async () => {
    const u = await h.createStaff(["reception"]);
    const c = await h.login(u, STAFF_PORTAL);
    const evil = await c.post("/v1/auth/logout", {}, { origin: "https://evil.example" });
    expect(evil.statusCode).toBe(403);
    expect(evil.json()).toMatchObject({ code: "csrf_failed" });
    expect((await c.post("/v1/auth/logout", {}, { origin: h.env.CORS_ORIGINS[0]! })).statusCode).toBe(200);
  });

  it("does not parse text/plain bodies (no 'simple' cross-site POST)", async () => {
    const r = await h.app.inject({ method: "POST", url: "/v1/auth/login", headers: { "content-type": "text/plain" }, payload: "{}" });
    expect(r.statusCode).toBe(415);
  });
});

describe("TOTP (optional 2FA for staff)", () => {
  it("setup -> enable -> login requires a code -> replayed code is refused -> disable", async () => {
    const u = await h.createStaff(["admin"]);
    const c = await h.login(u, "portal_admin");
    const setup = (await c.post("/v1/auth/2fa/setup")).json<{ secret: string; otpauthUrl: string }>();
    h.secret(setup.secret);
    expect(setup.otpauthUrl).toMatch(/^otpauth:\/\/totp\//);
    const secret = base32Decode(setup.secret);
    const stored = await h.db.totpSecret.findUniqueOrThrow({ where: { userId: u.id } });
    expect(stored.secretEnc).not.toContain(setup.secret); // encrypted at rest
    expect((await c.post("/v1/auth/2fa/enable", { code: "000000" })).statusCode).toBe(401);
    const now = Date.now();
    expect((await c.post("/v1/auth/2fa/enable", { code: totpAt(secret, now) })).statusCode).toBe(200);

    const noCode = await h.client("portal_admin").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_admin" });
    expect(noCode.statusCode).toBe(401);
    expect(noCode.json()).toMatchObject({ code: "totp_required" });

    // the code used to enable is spent; the next step's code works once
    const next = totpAt(secret, now + 30_000);
    h.clock.offsetMs = 30_000;
    try {
      const ok = await h.client("portal_admin").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_admin", totp: next });
      expect(ok.statusCode).toBe(200);
      const replay = await h.client("portal_admin").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_admin", totp: next });
      expect(replay.statusCode).toBe(401);
      expect(replay.json()).toMatchObject({ code: "invalid_credentials" });
      h.clock.offsetMs = 60_000;
      expect((await c.post("/v1/auth/2fa/disable", { code: totpAt(secret, now + 60_000) })).statusCode).toBe(200);
    } finally {
      h.clock.offsetMs = 0;
    }
    expect(await h.db.totpSecret.count({ where: { userId: u.id } })).toBe(0);
    expect((await h.auditRows({ entityId: u.id, action: { startsWith: "auth.2fa." } })).map((a) => a.action)).toEqual(["auth.2fa.setup", "auth.2fa.enable", "auth.2fa.disable"]);
  });

  it("patients cannot set up TOTP", async () => {
    const mobile = h.uniqueMobile();
    const c = h.client("portal_patient");
    const code = await h.otpFor(c, mobile);
    expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(200);
    expect((await c.post("/v1/auth/2fa/setup")).statusCode).toBe(403);
  });
});

describe("patient mobile OTP", () => {
  it("request -> verify signs in, creates a patient account; the code is stored only as a hash", async () => {
    const mobile = h.uniqueMobile();
    const c = h.client("portal_patient");
    const req = await c.post("/v1/auth/otp/request", { mobile: `+91 ${mobile.slice(0, 5)} ${mobile.slice(5)}` });
    expect(req.statusCode).toBe(202);
    expect(req.json()).toMatchObject({ status: "sent", expiresInSeconds: 300 });
    const sent = h.memory.sms.sent.find((m) => m.to === mobile)!;
    const code = h.secret(/(\d{6})/.exec(sent.body)![1]!);
    expect(sent.body).toContain("నారాయణ"); // Telugu first
    const row = await h.db.patientOtp.findFirstOrThrow({ where: { mobile } });
    expect(row.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.codeHash).not.toContain(code);
    const msg = await h.db.message.findFirstOrThrow({ where: { toAddress: mobile } });
    expect(msg.body).not.toContain(code); // the notification log keeps a masked body
    const v = await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" });
    expect(v.statusCode).toBe(200);
    expect(v.json()).toMatchObject({ roles: ["patient"], permissions: ["file.upload.prescription"] });
    expect(await h.db.user.count({ where: { mobile } })).toBe(1);
  });

  it("a used code cannot be used again", async () => {
    const mobile = h.uniqueMobile();
    const c = h.client("portal_patient");
    const code = await h.otpFor(c, mobile);
    expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(200);
    const again = await h.client("portal_patient").post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" });
    expect(again.statusCode).toBe(401);
    expect(again.json()).toMatchObject({ code: "invalid_credentials" });
  });

  it("an expired code is refused with otp_expired", async () => {
    const mobile = h.uniqueMobile();
    const c = h.client("portal_patient");
    const code = await h.otpFor(c, mobile);
    h.clock.offsetMs = 5 * 60_000 + 1_000;
    try {
      const r = await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" });
      expect(r.statusCode).toBe(401);
      expect(r.json()).toMatchObject({ code: "otp_expired" });
    } finally {
      h.clock.offsetMs = 0;
    }
  });

  it("5 wrong codes burn the code (the right one no longer works)", async () => {
    const mobile = h.uniqueMobile();
    const c = h.client("portal_patient");
    const code = await h.otpFor(c, mobile);
    const wrong = code === "111111" ? "222222" : "111111";
    for (let i = 0; i < 5; i++) expect((await c.post("/v1/auth/otp/verify", { mobile, code: wrong, portal: "portal_patient" })).statusCode).toBe(401);
    expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(401);
  });

  it("a new code invalidates the previous one", async () => {
    const mobile = h.uniqueMobile();
    const c = h.client("portal_patient");
    const first = await h.otpFor(c, mobile);
    await h.redis.del(`${h.prefix}otp:resend:${mobile}`); // skip the 30 s resend wait
    const second = await h.otpFor(c, mobile);
    expect((await c.post("/v1/auth/otp/verify", { mobile, code: first, portal: "portal_patient" })).statusCode).toBe(401);
    expect((await c.post("/v1/auth/otp/verify", { mobile, code: second, portal: "portal_patient" })).statusCode).toBe(200);
  });

  it("per-mobile limits: resend wait, then at most 3 codes per 10 minutes (429)", async () => {
    const mobile = h.uniqueMobile();
    const c = h.client("portal_patient");
    expect((await c.post("/v1/auth/otp/request", { mobile })).statusCode).toBe(202);
    const tooSoon = await c.post("/v1/auth/otp/request", { mobile });
    expect(tooSoon.statusCode).toBe(429);
    expect(tooSoon.json()).toMatchObject({ code: "rate_limited" });
    for (let i = 0; i < 2; i++) {
      await h.redis.del(`${h.prefix}otp:resend:${mobile}`);
      expect((await c.post("/v1/auth/otp/request", { mobile })).statusCode).toBe(202);
    }
    await h.redis.del(`${h.prefix}otp:resend:${mobile}`);
    expect((await c.post("/v1/auth/otp/request", { mobile })).statusCode).toBe(429);
  });

  it("mobile sign-in is not accepted for staff portals", async () => {
    const mobile = h.uniqueMobile();
    const c = h.client("portal_admin");
    const code = await h.otpFor(c, mobile);
    expect((await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_admin" })).statusCode).toBe(403);
  });

  it("links an existing patient record with that mobile", async () => {
    const mobile = h.uniqueMobile();
    const p = await h.db.patient.create({ data: { uhid: `NMH-2026-${String(Date.now() % 1_000_000).padStart(6, "0")}`, name: `Linked ${h.tag}`, mobile, mock: true } });
    try {
      const c = h.client("portal_patient");
      const code = await h.otpFor(c, mobile);
      const v = await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" });
      expect(v.json()).toMatchObject({ patientId: p.id });
    } finally {
      await h.db.user.deleteMany({ where: { mobile } });
      await h.jobsDb.$transaction([h.jobsDb.$executeRawUnsafe(`SET LOCAL ROLE nmh_maintenance`), h.jobsDb.patient.delete({ where: { id: p.id } })]);
    }
  });
});

describe("portal switching (dev SSO)", () => {
  it("one-time code opens an allowed portal once; refuses portals the role cannot use", async () => {
    const u = await h.createStaff(["admin", "reception"]);
    const c = await h.login(u, "portal_admin");
    expect((await c.post("/v1/auth/switch-portal", { targetPortal: "portal_lab" })).statusCode).toBe(403);
    expect((await c.post("/v1/auth/switch-portal", { targetPortal: "portal_admin" })).statusCode).toBe(400); // same portal
    const ex = (await c.post("/v1/auth/switch-portal", { targetPortal: "portal_reception" })).json<{ code: string }>();
    h.secret(ex.code);
    const target = h.client("portal_reception");
    const r = await target.post("/v1/auth/exchange", { code: ex.code });
    expect(r.statusCode).toBe(200);
    expect((await target.get("/v1/auth/me")).statusCode).toBe(200);
    expect((await h.client("portal_reception").post("/v1/auth/exchange", { code: ex.code })).statusCode).toBe(401);
  });

  it("an expired code is refused", async () => {
    const u = await h.createStaff(["content_editor", "lab"]);
    const c = await h.login(u, "portal_admin");
    const ex = (await c.post("/v1/auth/switch-portal", { targetPortal: "portal_lab" })).json<{ code: string }>();
    h.secret(ex.code);
    h.clock.offsetMs = 61_000;
    try {
      expect((await h.client("portal_lab").post("/v1/auth/exchange", { code: ex.code })).statusCode).toBe(401);
    } finally {
      h.clock.offsetMs = 0;
    }
  });
});

describe("password change", () => {
  it("needs the current password, signs out other devices, emits an event, audit has no password", async () => {
    const u = await h.createStaff(["billing"]);
    const c1 = await h.login(u, "portal_billing");
    const c2 = await h.login(u, "portal_billing");
    const next = h.secret(`New-${h.tag}-Passw0rd!`);
    expect((await c1.post("/v1/auth/password", { currentPassword: "wrong-password-1", newPassword: next })).statusCode).toBe(401);
    expect((await c1.post("/v1/auth/password", { currentPassword: u.password, newPassword: next })).statusCode).toBe(200);
    expect((await c1.get("/v1/auth/me")).statusCode).toBe(200);
    expect((await c2.get("/v1/auth/me")).statusCode).toBe(401);
    expect((await h.client("portal_billing").post("/v1/auth/login", { identifier: u.username, password: next, portal: "portal_billing" })).statusCode).toBe(200);
    const audit = await h.auditRows({ action: "auth.password.change", entityId: u.id });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit.map((a) => [a.before, a.after]))).not.toContain(next);
    expect(await h.db.outboxEvent.count({ where: { type: "auth.password.changed", aggregateId: u.id } })).toBe(1);
  });
});
