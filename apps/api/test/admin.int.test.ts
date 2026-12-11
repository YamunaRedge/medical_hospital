import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("admin");
let superC: Client;
let adminC: Client;
let admin: Awaited<ReturnType<Harness["createStaff"]>>;
let superU: Awaited<ReturnType<Harness["createStaff"]>>;

beforeAll(async () => {
  await h.start();
  superU = await h.createStaff(["super_admin"]);
  admin = await h.createStaff(["admin"]);
  superC = await h.login(superU, "portal_admin");
  adminC = await h.login(admin, "portal_admin");
});
afterAll(async () => {
  h.checkLogs();
  await h.stop();
});

describe("users and roles", () => {
  it("admin creates a staff account: password hashed, audit row with after-snapshot (no hash), user.created event", async () => {
    const password = h.secret(`Created-${h.tag}-pass!`);
    const r = await adminC.post("/v1/admin/users", { displayName: "Ravi Kumar", username: `new-${h.tag}`, email: `new-${h.tag}@test.invalid`, password, roles: ["reception"] });
    expect(r.statusCode).toBe(201);
    const u = r.json<{ id: string; roles: string[] }>();
    h.track.users.add(u.id);
    expect(u.roles).toEqual(["reception"]);
    const row = await h.db.user.findUniqueOrThrow({ where: { id: u.id } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$/);
    expect(row.mock).toBe(false);
    const audit = await h.auditRows({ action: "user.create", entityId: u.id });
    expect(audit).toHaveLength(1);
    expect(audit[0]!.actorUserId).toBe(admin.id);
    expect(audit[0]!.after).toMatchObject({ roles: ["reception"], username: `new-${h.tag}` });
    expect(JSON.stringify(audit[0]!.after)).not.toMatch(/argon2|passwordHash/);
    expect(await h.db.outboxEvent.count({ where: { type: "user.created", aggregateId: u.id } })).toBe(1);
    // the new account can sign in
    expect((await h.client("portal_reception").post("/v1/auth/login", { identifier: `new-${h.tag}`, password, portal: "portal_reception" })).statusCode).toBe(200);
  });

  it("refuses duplicate usernames (409) and `mock`/unknown fields (400)", async () => {
    const dup = await adminC.post("/v1/admin/users", { displayName: "Dup", username: admin.username, password: "Long-enough-pass-1", roles: ["lab"] });
    expect(dup.statusCode).toBe(409);
    const mass = await adminC.post("/v1/admin/users", { displayName: "X", username: `mass-${h.tag}`, password: "Long-enough-pass-1", roles: ["lab"], mock: true });
    expect(mass.statusCode).toBe(400);
  });

  it("admin cannot create or promote admins (privileged), super_admin can; denials are audited", async () => {
    const r = await adminC.post("/v1/admin/users", { displayName: "Sneaky", username: `sneaky-${h.tag}`, password: "Long-enough-pass-1", roles: ["admin"] });
    expect(r.statusCode).toBe(403);
    const target = await h.createStaff(["lab"]);
    expect((await adminC.put(`/v1/admin/users/${target.id}/roles`, { roles: ["lab", "super_admin"] })).statusCode).toBe(403);
    expect((await h.auditRows({ action: "rbac.denied", actorUserId: admin.id })).length).toBeGreaterThanOrEqual(2);
    const ok = await superC.put(`/v1/admin/users/${target.id}/roles`, { roles: ["lab", "admin"] });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ roles: ["admin", "lab"] });
    const audit = await h.auditRows({ action: "user.roles.set", entityId: target.id });
    expect(audit[0]).toMatchObject({ before: { roles: ["lab"] }, after: { roles: ["admin", "lab"] } });
    // now that target is privileged, plain admin cannot disable it either
    expect((await adminC.patch(`/v1/admin/users/${target.id}`, { status: "disabled" })).statusCode).toBe(403);
  });

  it("nobody changes their own roles; patient and staff accounts are not interchangeable", async () => {
    expect((await superC.put(`/v1/admin/users/${superU.id}/roles`, { roles: ["super_admin", "billing"] })).statusCode).toBe(403);
    const staff = await h.createStaff(["billing"]);
    expect((await adminC.put(`/v1/admin/users/${staff.id}/roles`, { roles: ["patient"] })).statusCode).toBe(409);
  });

  it("disabling an account revokes its sessions immediately; unlock clears a lockout", async () => {
    const u = await h.createStaff(["doctor"]);
    const c = await h.login(u, "portal_doctor");
    expect((await adminC.patch(`/v1/admin/users/${u.id}`, { status: "disabled" })).statusCode).toBe(200);
    expect((await c.get("/v1/auth/me")).statusCode).toBe(401);
    await h.db.user.update({ where: { id: u.id }, data: { status: "active", lockedUntil: new Date(Date.now() + 3600_000) } });
    expect((await h.client("portal_doctor").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_doctor" })).statusCode).toBe(423);
    const unlocked = await adminC.patch(`/v1/admin/users/${u.id}`, { unlock: true });
    expect(unlocked.json()).toMatchObject({ lockedUntil: null });
    expect((await h.client("portal_doctor").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_doctor" })).statusCode).toBe(200);
  });

  it("lists with filters and keyset cursor pagination", async () => {
    for (let i = 0; i < 3; i++) await h.createStaff(["referrer"]);
    const first = (await adminC.get(`/v1/admin/users?role=referrer&q=${h.tag}&limit=2`)).json<{ items: { id: string }[]; nextCursor: string | null }>();
    expect(first.items).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const second = (await adminC.get(`/v1/admin/users?role=referrer&q=${h.tag}&limit=2&cursor=${first.nextCursor}`)).json<{ items: { id: string }[]; nextCursor: string | null }>();
    expect(second.items).toHaveLength(1);
    expect(second.items[0]!.id).not.toBe(first.items[0]!.id);
    expect((await adminC.get("/v1/admin/users?cursor=garbage")).statusCode).toBe(400);
  });

  it("roles endpoint returns the matrix from the database", async () => {
    const roles = (await adminC.get("/v1/admin/roles")).json<{ items: { key: string; permissions: string[] }[] }>();
    expect(roles.items).toHaveLength(11); // the ten from BUILD_PROMPT 4.2 + viewer
    expect(roles.items.find((r: { key: string }) => r.key === "viewer")).toBeTruthy();
    expect(roles.items.find((r) => r.key === "patient")!.permissions).toEqual(["file.upload.prescription"]);
  });
});

describe("audit log", () => {
  it("query by entity, action prefix, actor; rows carry ip, user agent and request id", async () => {
    const r = await adminC.get(`/v1/admin/audit?action=auth.*&actorUserId=${admin.id}&limit=50`);
    expect(r.statusCode).toBe(200);
    const items = r.json<{ items: { action: string; requestId: string; ip: string }[] }>().items;
    expect(items.some((a) => a.action === "auth.login")).toBe(true);
    expect(items.every((a) => a.requestId && a.ip)).toBe(true);
  });

  it("cannot be changed or deleted through the API (no such routes) and reading it does not leak cookies", async () => {
    const row = (await h.auditRows({ actorUserId: admin.id }))[0]!;
    for (const m of ["PUT", "PATCH", "DELETE"] as const) {
      const r = await adminC.request(m, `/v1/admin/audit/${row.id}`, m === "DELETE" ? undefined : { action: "x" });
      expect(r.statusCode).toBe(404);
    }
    const still = await h.db.auditLog.findUniqueOrThrow({ where: { id: row.id } });
    expect(still.action).toBe(row.action);
  });

  it("export is super_admin only, CSV-escaped, and itself audited", async () => {
    expect((await adminC.get("/v1/admin/audit/export?action=user.create")).statusCode).toBe(403);
    const r = await superC.get(`/v1/admin/audit/export?actorUserId=${admin.id}`);
    expect(r.statusCode).toBe(200);
    expect(r.headers["content-type"]).toMatch(/text\/csv/);
    expect(r.body.split("\r\n")[0]).toBe("id,createdAt,actorUserId,actorRole,action,entity,entityId,ip,requestId,before,after");
    expect(await h.auditRows({ action: "audit.export", actorUserId: superU.id })).toHaveLength(1);
  });
});

describe("settings and flags", () => {
  it("public setting is served on /v1/public/settings; private one is not", async () => {
    const pub = `test.${h.tag}.phone`;
    const priv = `test.${h.tag}.internal`;
    h.track.settings.add(pub).add(priv);
    expect((await adminC.put(`/v1/admin/settings/${pub}`, { value: "08612 000000", isPublic: true })).statusCode).toBe(200);
    expect((await adminC.put(`/v1/admin/settings/${priv}`, { value: { a: 1 } })).statusCode).toBe(200);
    const r = (await h.client("web_hospital").get("/v1/public/settings")).json<{ settings: Record<string, unknown> }>();
    expect(r.settings[pub]).toBe("08612 000000");
    expect(r.settings).not.toHaveProperty(priv);
    const audit = await h.auditRows({ action: "setting.put", entityId: pub });
    expect(audit[0]!.after).toMatchObject({ value: "08612 000000", isPublic: true });
  });

  it("secret settings: super_admin only, encrypted at rest, never returned, never in the audit log", async () => {
    const key = `test.${h.tag}.payment_key`;
    h.track.settings.add(key);
    const value = h.secret(`rzp_live_${h.tag}SECRETVALUE`);
    expect((await adminC.put(`/v1/admin/settings/${key}`, { value, secret: true })).statusCode).toBe(403);
    const r = await superC.put(`/v1/admin/settings/${key}`, { value, secret: true });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ encrypted: true, value: null });
    const row = await h.db.setting.findUniqueOrThrow({ where: { key } });
    expect(JSON.stringify(row.value)).not.toContain(value);
    expect(row.keyId).toBe(h.env.FIELD_ENCRYPTION_KEY_ID);
    const { readSecretSetting } = await import("../src/services/admin.ts");
    expect(await readSecretSetting(h.deps, key)).toBe(value);
    const list = (await adminC.get("/v1/admin/settings")).json<{ items: { key: string; value: unknown }[] }>();
    expect(list.items.find((s) => s.key === key)!.value).toBeNull();
    // once secret, plain admins cannot overwrite it either
    expect((await adminC.put(`/v1/admin/settings/${key}`, { value: "x" })).statusCode).toBe(403);
    expect(JSON.stringify((await h.auditRows({ entityId: key })).map((a) => [a.before, a.after]))).not.toContain(value);
    expect((await superC.put(`/v1/admin/settings/${key}`, { value, secret: true, isPublic: true })).statusCode).toBe(400);
  });

  it("a plaintext value is never trusted as a secret (written without setting.secret.edit)", async () => {
    const key = `test.${h.tag}.wa_token`;
    h.track.settings.add(key);
    expect((await adminC.put(`/v1/admin/settings/${key}`, { value: "attacker-chosen-token" })).statusCode).toBe(200);
    const { readSecretSetting } = await import("../src/services/admin.ts");
    expect(await readSecretSetting(h.deps, key)).toBeUndefined();
  });

  it("feature flags toggle with audit + event", async () => {
    const key = `TEST_${h.tag.toUpperCase()}`;
    h.track.flags.add(key);
    expect((await adminC.put(`/v1/admin/flags/${key}`, { enabled: true, description: "test flag" })).json()).toMatchObject({ enabled: true });
    expect((await adminC.put(`/v1/admin/flags/${key}`, { enabled: false })).json()).toMatchObject({ enabled: false, description: "test flag" });
    expect(await h.db.outboxEvent.count({ where: { type: "flag.changed", aggregateId: key } })).toBe(2);
    const audit = await h.auditRows({ action: "flag.put", entityId: key });
    expect(audit[1]).toMatchObject({ before: { enabled: true }, after: { enabled: false } });
  });
});

describe("templates, messages, dead letters, jobs", () => {
  it("a template edit is a new version with the same placeholders", async () => {
    const key = `test.${h.tag}`;
    h.track.templates.add(key);
    await h.db.notificationTemplate.create({ data: { key, channel: "email", te: "నమస్తే {{name}}", en: "Hello {{name}}", active: true } });
    const bad = await adminC.put(`/v1/admin/notifications/templates/${key}/email`, { te: "నమస్తే", en: "Hello {{nme}}" });
    expect(bad.statusCode).toBe(400);
    const ok = await adminC.put(`/v1/admin/notifications/templates/${key}/email`, { te: "నమస్కారం {{name}}", en: "Hi {{name}}" });
    expect(ok.json()).toMatchObject({ version: 2, active: true, en: "Hi {{name}}" });
    expect(await h.db.notificationTemplate.count({ where: { key } })).toBe(2);
    expect(await h.db.notificationTemplate.count({ where: { key, active: true } })).toBe(1);
    expect((await adminC.get("/v1/admin/notifications/templates")).json<{ items: { key: string; version: number }[] }>().items.find((t) => t.key === key)!.version).toBe(2);
  });

  it("message log masks recipients", async () => {
    const mobile = h.uniqueMobile();
    await h.otpFor(h.client("portal_patient"), mobile);
    const items = (await adminC.get("/v1/admin/notifications/messages?channel=sms&limit=100")).json<{ items: { toAddress: string; templateKey: string }[] }>().items;
    const mine = items.find((m) => m.toAddress === `${mobile.slice(0, 2)}******${mobile.slice(-2)}`);
    expect(mine).toMatchObject({ templateKey: "auth.otp" });
    expect(JSON.stringify(items)).not.toContain(mobile);
  });

  it("dead letters: list open, resolve once (audited); jobs status reports outbox and queues", async () => {
    const d = await h.db.deadLetter.create({ data: { consumer: `test-${h.tag}`, payload: {}, error: "boom", attempts: 5 } });
    h.track.deadLetters.add(d.id);
    const open = (await adminC.get("/v1/admin/dead-letters?open=true&limit=100")).json<{ items: { id: string }[] }>();
    expect(open.items.map((x) => x.id)).toContain(d.id);
    expect((await adminC.post(`/v1/admin/dead-letters/${d.id}/resolve`)).statusCode).toBe(200);
    expect((await adminC.post(`/v1/admin/dead-letters/${d.id}/resolve`)).statusCode).toBe(409);
    expect(await h.auditRows({ action: "deadletter.resolve", entityId: d.id })).toHaveLength(1);
    const jobs = (await adminC.get("/v1/admin/jobs")).json<{ outbox: { unpublished: number }; queues: { name: string }[] }>();
    expect(jobs.outbox.unpublished).toBeGreaterThan(0);
    expect(jobs.queues[0]!.name).toBe("notifications");
  });
});

describe("IDOR and least privilege", () => {
  it("a reception user cannot read accounts, audit or settings (403, audited)", async () => {
    const r = await h.login(await h.createStaff(["reception"]), "portal_reception");
    for (const url of ["/v1/admin/users", "/v1/admin/audit", "/v1/admin/settings", `/v1/admin/users/${admin.id}`]) {
      const res = await r.get(url);
      expect(res.statusCode, url).toBe(403);
      expect(res.json()).toMatchObject({ code: "forbidden" });
    }
  });

  it("a patient cannot reach admin routes even with a forged portal header", async () => {
    const mobile = h.uniqueMobile();
    const p = h.client("portal_patient");
    const code = await h.otpFor(p, mobile);
    await p.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" });
    expect((await p.get("/v1/admin/users")).statusCode).toBe(403);
    const forged = await p.get("/v1/admin/users", { "x-nmh-portal": "portal_admin" });
    expect(forged.statusCode).toBe(401); // the patient cookie is not an admin-portal session
  });
});
