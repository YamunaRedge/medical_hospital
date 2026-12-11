/**
 * Concurrency proofs for the M2 review findings: racing requests must not get more guesses
 * than the limits allow, a code must not be spent twice, and parallel tabs must not kill a
 * session. Requests are fired truly in parallel (Promise.all) from different client IPs.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { base32Decode, totpAt } from "../src/lib/totp.ts";
import { Client, Harness } from "./harness.ts";

const h = new Harness("auth-races");
beforeAll(async () => {
  await h.start();
});
afterAll(async () => {
  h.checkLogs();
  await h.stop();
});

describe("brute force under concurrency", () => {
  it("20 parallel wrong passwords from 20 IPs: at most 5 are ever checked; then even the right password is 423", async () => {
    const u = await h.createStaff(["reception"]);
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) => h.client("portal_reception").post("/v1/auth/login", { identifier: u.username, password: `wrong-guess-${i}`, portal: "portal_reception" })),
    );
    const codes = results.map((r) => r.statusCode);
    expect(codes.filter((c) => c === 200)).toHaveLength(0);
    expect(codes.every((c) => c === 401 || c === 423)).toBe(true);
    // Every real password comparison leaves a "bad_password" attempt; the rest were refused as locked.
    const checked = await h.db.loginAttempt.count({ where: { userId: u.id, reason: "bad_password" } });
    expect(checked).toBeLessThanOrEqual(5);
    expect(await h.db.loginAttempt.count({ where: { userId: u.id, reason: "locked" } })).toBe(20 - checked);
    const right = await h.client("portal_reception").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_reception" });
    expect(right.statusCode).toBe(423);
    expect(await h.auditRows({ action: "auth.lockout", entityId: u.id })).toHaveLength(1); // one lock, one event
    expect(await h.db.outboxEvent.count({ where: { type: "auth.user.locked", aggregateId: u.id } })).toBe(1);
  });

  it("the right password racing with wrong ones cannot clear a lock that a racing failure set", async () => {
    const u = await h.createStaff(["doctor"]);
    // 4 failures first, then the 5th failure and the right password race.
    for (let i = 0; i < 4; i++) await h.client("portal_doctor").post("/v1/auth/login", { identifier: u.username, password: `w-${i}-xxxx`, portal: "portal_doctor" });
    await Promise.all([
      h.client("portal_doctor").post("/v1/auth/login", { identifier: u.username, password: "w-last-xxxx", portal: "portal_doctor" }),
      h.client("portal_doctor").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_doctor" }),
    ]);
    const row = await h.db.user.findUniqueOrThrow({ where: { id: u.id } });
    const sessions = await h.db.session.count({ where: { userId: u.id } });
    // Either the right password won the 5th slot first (signed in, never locked), or the lock
    // committed first and stands. Never both: a session AND a cleared lock set after the read.
    if (sessions === 1) expect(row.lockedUntil).toBeNull();
    else expect(row.lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    expect(await h.db.loginAttempt.count({ where: { userId: u.id, reason: { in: ["bad_password"] } } })).toBeLessThanOrEqual(5);
  });

  it("20 parallel wrong OTP guesses spend exactly 5 attempts; the right code is then refused", async () => {
    const mobile = h.uniqueMobile();
    const code = await h.otpFor(h.client("portal_patient"), mobile);
    const wrong = code === "000000" ? "000001" : "000000";
    const results = await Promise.all(Array.from({ length: 20 }, () => h.client("portal_patient").post("/v1/auth/otp/verify", { mobile, code: wrong, portal: "portal_patient" })));
    expect(results.every((r) => r.statusCode === 401)).toBe(true);
    const otp = await h.db.patientOtp.findFirstOrThrow({ where: { mobile }, orderBy: { createdAt: "desc" } });
    expect(otp.attempts).toBe(5);
    expect((await h.client("portal_patient").post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })).statusCode).toBe(401);
  });

  it("one OTP code fired 5 times in parallel signs in exactly once", async () => {
    const mobile = h.uniqueMobile();
    const code = await h.otpFor(h.client("portal_patient"), mobile);
    const results = await Promise.all(Array.from({ length: 5 }, () => h.client("portal_patient").post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" })));
    expect(results.filter((r) => r.statusCode === 200)).toHaveLength(1);
  });

  it("one TOTP code fired 5 times in parallel signs in exactly once", async () => {
    const u = await h.createStaff(["billing"]);
    const c = await h.login(u, "portal_billing");
    const setup = (await c.post("/v1/auth/2fa/setup")).json<{ secret: string }>();
    h.secret(setup.secret);
    const secret = base32Decode(setup.secret);
    const t0 = Date.now();
    expect((await c.post("/v1/auth/2fa/enable", { code: totpAt(secret, t0) })).statusCode).toBe(200);
    h.clock.offsetMs = 30_000;
    try {
      const code = totpAt(secret, t0 + 30_000);
      const results = await Promise.all(Array.from({ length: 5 }, () => h.client("portal_billing").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_billing", totp: code })));
      expect(results.filter((r) => r.statusCode === 200)).toHaveLength(1);
    } finally {
      h.clock.offsetMs = 0;
    }
  });

  it("guessing the current password through /auth/password counts toward lockout", async () => {
    const u = await h.createStaff(["lab"]);
    const c = await h.login(u, "portal_lab");
    const codes: number[] = [];
    for (let i = 0; i < 6; i++) codes.push((await c.post("/v1/auth/password", { currentPassword: `guess-${i}-xxxx`, newPassword: "Long-enough-new-1" })).statusCode);
    expect(codes).toEqual([401, 401, 401, 401, 423, 423]);
    expect((await h.client("portal_lab").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_lab" })).statusCode).toBe(423);
  });
});

describe("refresh races", () => {
  it("two tabs refreshing at the same moment: one rotates, the other gets 409; the session survives", async () => {
    const u = await h.createStaff(["pharmacist"]);
    const c = await h.login(u, "portal_pharmacy");
    const token = c.jar.get("nmh_rt_portal_pharmacy")!.value;
    const tab2 = h.client("portal_pharmacy");
    tab2.jar.set("nmh_rt_portal_pharmacy", { value: token, path: "/v1/auth" });
    const [a, b] = await Promise.all([c.post("/v1/auth/refresh"), tab2.post("/v1/auth/refresh")]);
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    const winner = a.statusCode === 200 ? c : tab2;
    expect((await winner.get("/v1/auth/me")).statusCode).toBe(200);
    expect(await h.auditRows({ action: "auth.refresh.reuse_detected", actorUserId: u.id })).toHaveLength(0);
  });

  it("after the 10 s grace window, the same stale token is treated as theft", async () => {
    const u = await h.createStaff(["pharmacist"]);
    const c = await h.login(u, "portal_pharmacy");
    const stale = c.jar.get("nmh_rt_portal_pharmacy")!.value;
    expect((await c.post("/v1/auth/refresh")).statusCode).toBe(200);
    h.clock.offsetMs = 11_000;
    try {
      const thief = h.client("portal_pharmacy");
      thief.jar.set("nmh_rt_portal_pharmacy", { value: stale, path: "/v1/auth" });
      expect((await thief.post("/v1/auth/refresh")).statusCode).toBe(401);
      expect((await c.get("/v1/auth/me")).statusCode).toBe(401);
    } finally {
      h.clock.offsetMs = 0;
    }
  });
});

describe("single sign-on across portals (/v1/auth/sso)", () => {
  it("a session on one portal opens another portal the account may use; never one it may not", async () => {
    const u = await h.createStaff(["content_editor", "reception"]);
    const browser = await h.login(u, "portal_admin");
    // same browser (same cookie jar), now acting as the reception portal
    const asReception = new Client(h, "portal_reception", browser.ip);
    for (const [k, v] of browser.jar) asReception.jar.set(k, v);
    expect((await asReception.get("/v1/auth/me")).statusCode).toBe(401); // no reception session yet
    const sso = await asReception.post("/v1/auth/sso");
    expect(sso.statusCode).toBe(200);
    expect(sso.json()).toMatchObject({ portal: "portal_reception" });
    expect((await asReception.get("/v1/auth/me")).statusCode).toBe(200);
    expect((await h.auditRows({ action: "auth.login", actorUserId: u.id })).some((a) => (a.after as { method?: string }).method === "sso")).toBe(true);

    const asLab = new Client(h, "portal_lab", browser.ip);
    for (const [k, v] of browser.jar) asLab.jar.set(k, v);
    expect((await asLab.post("/v1/auth/sso")).statusCode).toBe(403);
  });

  it("a revoked or missing source session gives 401", async () => {
    const u = await h.createStaff(["content_editor", "reception"]);
    const browser = await h.login(u, "portal_admin");
    await browser.post("/v1/auth/logout");
    const target = h.client("portal_reception");
    expect((await target.post("/v1/auth/sso")).statusCode).toBe(401);
  });

  it("an SSO session keeps the source's absolute expiry and belongs to its family: reuse detection revokes it too", async () => {
    const u = await h.createStaff(["content_editor", "reception"]);
    const browser = await h.login(u, "portal_admin");
    const stolen = browser.jar.get("nmh_rt_portal_admin")!.value;
    const source = await h.db.session.findFirstOrThrow({ where: { userId: u.id, portal: "portal_admin", revokedAt: null } });
    const asReception = new Client(h, "portal_reception", browser.ip);
    for (const [k, v] of browser.jar) asReception.jar.set(k, v);
    expect((await asReception.post("/v1/auth/sso")).statusCode).toBe(200);
    const ssoSession = await h.db.session.findFirstOrThrow({ where: { userId: u.id, portal: "portal_reception", revokedAt: null } });
    expect(ssoSession.expiresAt.getTime()).toBe(source.expiresAt.getTime()); // never extended
    expect(ssoSession.familyId).toBe(source.familyId);
    // the legitimate admin tab rotates; then a thief (other client) replays the stolen admin token
    expect((await browser.post("/v1/auth/refresh")).statusCode).toBe(200);
    const thief = h.client("portal_admin");
    thief.jar.set("nmh_rt_portal_admin", { value: stolen, path: "/v1/auth" });
    expect((await thief.post("/v1/auth/refresh", {}, { "user-agent": "curl/8.0" })).statusCode).toBe(401);
    // the whole family is gone: the rotated admin session AND the SSO-made reception session
    expect((await browser.get("/v1/auth/me")).statusCode).toBe(401);
    expect((await asReception.get("/v1/auth/me")).statusCode).toBe(401);
    expect(await h.db.session.count({ where: { userId: u.id, revokedAt: null } })).toBe(0);
  });

  it("a copied (already rotated) refresh token presented to /sso triggers reuse detection", async () => {
    const u = await h.createStaff(["content_editor", "reception"]);
    const browser = await h.login(u, "portal_admin");
    const stolen = browser.jar.get("nmh_rt_portal_admin")!.value;
    expect((await browser.post("/v1/auth/refresh")).statusCode).toBe(200);
    const thief = h.client("portal_reception");
    thief.jar.set("nmh_rt_portal_admin", { value: stolen, path: "/v1/auth" });
    expect((await thief.post("/v1/auth/sso")).statusCode).toBe(401);
    expect((await browser.get("/v1/auth/me")).statusCode).toBe(401);
    expect(await h.auditRows({ action: "auth.refresh.reuse_detected", actorUserId: u.id })).toHaveLength(1);
  });

  it("a cookie planted under another portal's name is ignored (login-CSRF from a sibling subdomain)", async () => {
    const attacker = await h.createStaff(["content_editor", "reception"]);
    const a = await h.login(attacker, "portal_admin");
    const victim = h.client("portal_reception");
    // the attacker's admin refresh token planted as if it were the victim's lab-portal cookie
    victim.jar.set("nmh_rt_portal_lab", { value: a.jar.get("nmh_rt_portal_admin")!.value, path: "/v1/auth" });
    expect((await victim.post("/v1/auth/sso")).statusCode).toBe(401);
    expect((await h.auditRows({ action: "auth.login.failed" })).some((r) => (r.after as { reason?: string }).reason === "no_live_source_session")).toBe(true);
  });

  it("the refresh grace window does not apply from a different IP", async () => {
    const u = await h.createStaff(["pharmacist"]);
    const c = await h.login(u, "portal_pharmacy");
    const stale = c.jar.get("nmh_rt_portal_pharmacy")!.value;
    expect((await c.post("/v1/auth/refresh")).statusCode).toBe(200);
    const otherIp = h.client("portal_pharmacy"); // same User-Agent as the test client, different IP
    otherIp.jar.set("nmh_rt_portal_pharmacy", { value: stale, path: "/v1/auth" });
    expect((await otherIp.post("/v1/auth/refresh")).statusCode).toBe(401);
    expect((await c.get("/v1/auth/me")).statusCode).toBe(401);
  });

  it("refresh after the account lost its portal role is a clean 401 (no new session)", async () => {
    const admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
    const u = await h.createStaff(["billing"]);
    const c = await h.login(u, "portal_billing");
    expect((await admin.put(`/v1/admin/users/${u.id}/roles`, { roles: ["lab"] })).statusCode).toBe(200);
    const before = await h.db.session.count({ where: { userId: u.id } });
    const r = await c.post("/v1/auth/refresh");
    expect(r.statusCode).toBe(401);
    expect(r.json()).toMatchObject({ code: "unauthenticated" });
    expect(await h.db.session.count({ where: { userId: u.id } })).toBe(before);
  });

  it("exchange cannot launder a session: the exchanged one keeps the source's expiry and family, and dies with it", async () => {
    const u = await h.createStaff(["content_editor", "reception"]);
    const browser = await h.login(u, "portal_admin");
    const source = await h.db.session.findFirstOrThrow({ where: { userId: u.id, portal: "portal_admin", revokedAt: null } });
    const ex = (await browser.post("/v1/auth/switch-portal", { targetPortal: "portal_reception" })).json<{ code: string }>();
    h.secret(ex.code);
    const other = h.client("portal_reception");
    expect((await other.post("/v1/auth/exchange", { code: ex.code })).statusCode).toBe(200);
    const exchanged = await h.db.session.findFirstOrThrow({ where: { userId: u.id, portal: "portal_reception", revokedAt: null } });
    expect(exchanged.expiresAt.getTime()).toBe(source.expiresAt.getTime());
    expect(exchanged.familyId).toBe(source.familyId);
    // a code minted by a session that has since ended is refused
    const ex2 = (await browser.post("/v1/auth/switch-portal", { targetPortal: "portal_reception" })).json<{ code: string }>();
    h.secret(ex2.code);
    await browser.post("/v1/auth/logout");
    expect((await h.client("portal_reception").post("/v1/auth/exchange", { code: ex2.code })).statusCode).toBe(401);
    // and logging out of the source ended the exchanged session too (same family)
    expect((await other.get("/v1/auth/me")).statusCode).toBe(401);
  });

  it("logout ends every portal of that sign-in, so SSO cannot sign straight back in", async () => {
    const u = await h.createStaff(["content_editor", "reception"]);
    const browser = await h.login(u, "portal_admin");
    const asReception = new Client(h, "portal_reception", browser.ip);
    for (const [k, v] of browser.jar) asReception.jar.set(k, v);
    expect((await asReception.post("/v1/auth/sso")).statusCode).toBe(200);
    // share the jar both ways, like one browser
    for (const [k, v] of asReception.jar) browser.jar.set(k, v);
    const out = await asReception.post("/v1/auth/logout");
    expect(out.statusCode).toBe(200);
    expect(String(out.headers["set-cookie"])).toMatch(/nmh_rt_portal_admin=;/);
    expect((await browser.get("/v1/auth/me")).statusCode).toBe(401);
    const again = new Client(h, "portal_reception", browser.ip);
    for (const [k, v] of browser.jar) again.jar.set(k, v);
    expect((await again.post("/v1/auth/sso")).statusCode).toBe(401);
    expect(await h.db.session.count({ where: { userId: u.id, revokedAt: null } })).toBe(0);
  });

  it("'sign out this device' ends that device's whole family, not my other devices", async () => {
    const u = await h.createStaff(["content_editor", "reception"]);
    const laptop = await h.login(u, "portal_admin");
    const phone = await h.login(u, "portal_admin");
    const phoneReception = new Client(h, "portal_reception", phone.ip);
    for (const [k, v] of phone.jar) phoneReception.jar.set(k, v);
    expect((await phoneReception.post("/v1/auth/sso")).statusCode).toBe(200);
    const phoneSession = (await phone.get("/v1/auth/me")).json<{ sessionId: string }>().sessionId;
    expect((await laptop.delete(`/v1/auth/sessions/${phoneSession}`)).statusCode).toBe(200);
    expect((await phone.get("/v1/auth/me")).statusCode).toBe(401);
    expect((await phoneReception.get("/v1/auth/me")).statusCode).toBe(401);
    expect((await laptop.get("/v1/auth/me")).statusCode).toBe(200);
  });

  it("SSO never replaces a session that belongs to another account (planted genuine cookie)", async () => {
    const attacker = await h.createStaff(["content_editor", "reception"]);
    const victim = await h.createStaff(["reception"]);
    const a = await h.login(attacker, "portal_admin");
    const v = await h.login(victim, "portal_reception");
    // the attacker's genuine admin cookie lands in the victim's browser
    v.jar.set("nmh_rt_portal_admin", a.jar.get("nmh_rt_portal_admin")!);
    const r = await v.post("/v1/auth/sso");
    expect(r.statusCode).toBe(409);
    expect((await v.get("/v1/auth/me")).json()).toMatchObject({ userId: victim.id });
  });

  it("SSO racing a refresh on the other portal gets 409, not a family revocation", async () => {
    const u = await h.createStaff(["content_editor", "reception"]);
    const browser = await h.login(u, "portal_admin");
    const old = browser.jar.get("nmh_rt_portal_admin")!.value;
    expect((await browser.post("/v1/auth/refresh")).statusCode).toBe(200);
    const sso = new Client(h, "portal_reception", browser.ip);
    sso.jar.set("nmh_rt_portal_admin", { value: old, path: "/v1/auth" });
    expect((await sso.post("/v1/auth/sso")).statusCode).toBe(409);
    expect((await browser.get("/v1/auth/me")).statusCode).toBe(200);
  });

  it("a sign-out that commits while SSO is creating a session wins: the new session is revoked (post-commit guard)", async () => {
    const u = await h.createStaff(["content_editor", "reception", "lab"]);
    const browser = await h.login(u, "portal_admin");
    const asReception = new Client(h, "portal_reception", browser.ip);
    for (const [k, v] of browser.jar) asReception.jar.set(k, v);
    expect((await asReception.post("/v1/auth/sso")).statusCode).toBe(200);
    // the state an in-flight logout leaves: a family member revoked "logout" during this request
    // (revokedAt after the request started), while the admin source is not revoked yet
    const sibling = await h.db.session.findFirstOrThrow({ where: { userId: u.id, portal: "portal_reception", revokedAt: null } });
    await h.db.session.update({ where: { id: sibling.id }, data: { revokedAt: new Date(Date.now() + 5_000), revokeReason: "logout" } });
    const asLab = new Client(h, "portal_lab", browser.ip);
    for (const [k, v] of browser.jar) asLab.jar.set(k, v);
    expect((await asLab.post("/v1/auth/sso")).statusCode).toBe(401);
    expect(await h.db.session.count({ where: { userId: u.id, portal: "portal_lab", revokedAt: null } })).toBe(0);
  });

  it("logout also ends the sessions behind every other portal cookie it clears (even another account's)", async () => {
    const a = await h.createStaff(["reception"]);
    const b = await h.createStaff(["content_editor"]);
    const browser = await h.login(a, "portal_reception");
    const other = await h.login(b, "portal_admin");
    browser.jar.set("nmh_rt_portal_admin", other.jar.get("nmh_rt_portal_admin")!);
    expect((await browser.post("/v1/auth/logout")).statusCode).toBe(200);
    expect(await h.db.session.count({ where: { userId: b.id, revokedAt: null } })).toBe(0);
  });

  it("removing a role revokes (not just blocks) that portal's sessions", async () => {
    const admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
    const u = await h.createStaff(["reception"]);
    await h.login(u, "portal_reception");
    expect((await admin.put(`/v1/admin/users/${u.id}/roles`, { roles: ["lab"] })).statusCode).toBe(200);
    const s = await h.db.session.findFirstOrThrow({ where: { userId: u.id, portal: "portal_reception" } });
    expect(s.revokeReason).toBe("role_removed");
    // giving the role back does not revive it
    expect((await admin.put(`/v1/admin/users/${u.id}/roles`, { roles: ["reception"] })).statusCode).toBe(200);
    expect((await h.db.session.findUniqueOrThrow({ where: { id: s.id } })).revokedAt).not.toBeNull();
  });

  it("removing a role ends that portal's session at once", async () => {
    const admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
    const u = await h.createStaff(["reception"]);
    const c = await h.login(u, "portal_reception");
    expect((await admin.put(`/v1/admin/users/${u.id}/roles`, { roles: ["lab"] })).statusCode).toBe(200);
    expect((await c.get("/v1/auth/me")).statusCode).toBe(401);
  });
});
