/**
 * RBAC matrix: one real account per role, signed in to that role's portal, calls every
 * permission-guarded endpoint. Expected outcome comes from ROLE_PERMISSIONS:
 *   allowed  -> neither 401 nor 403 (the request reaches the handler)
 *   denied   -> 403 forbidden, and an rbac.denied audit row
 * Requests are harmless when allowed (lookups of non-existent ids, test-only keys, duplicates).
 */
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { FILE_POLICY, PORTAL_ROLES, PORTAL_KEYS, ROLE_KEYS, ROLE_PERMISSIONS, type PermissionKey, type Portal, type RoleKey } from "@nmh/contracts";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("rbac-matrix");
const clients = new Map<RoleKey, Client>();
let existingUsername = "";

interface Probe {
  name: string;
  perm: PermissionKey;
  call: (c: Client) => ReturnType<Client["get"]>;
}

const NONE = "c0000000000000000000000000"; // a well-formed id that does not exist

const probes = (): Probe[] => {
  const t = h.tag;
  return [
    { name: "list users", perm: "user.read", call: (c) => c.get("/v1/admin/users?limit=1") },
    { name: "get user", perm: "user.read", call: (c) => c.get(`/v1/admin/users/${NONE}`) },
    { name: "list roles", perm: "user.read", call: (c) => c.get("/v1/admin/roles") },
    { name: "create user", perm: "user.manage", call: (c) => c.post("/v1/admin/users", { displayName: "Dup", username: existingUsername, password: "Long-enough-pass-1", roles: ["lab"] }) },
    { name: "update user", perm: "user.manage", call: (c) => c.patch(`/v1/admin/users/${NONE}`, { displayName: "Nobody" }) },
    { name: "set roles", perm: "role.assign", call: (c) => c.put(`/v1/admin/users/${NONE}/roles`, { roles: ["lab"] }) },
    { name: "query audit", perm: "audit.read", call: (c) => c.get("/v1/admin/audit?limit=1") },
    { name: "export audit", perm: "audit.export", call: (c) => c.get(`/v1/admin/audit/export?action=none.${t}`) },
    { name: "list settings", perm: "setting.read", call: (c) => c.get("/v1/admin/settings") },
    { name: "put setting", perm: "setting.edit", call: (c) => c.put(`/v1/admin/settings/test.${t}.matrix`, { value: 1 }) },
    { name: "list flags", perm: "setting.read", call: (c) => c.get("/v1/admin/flags") },
    { name: "put flag", perm: "flag.edit", call: (c) => c.put(`/v1/admin/flags/TEST_${t.toUpperCase()}_M`, { enabled: false }) },
    { name: "list templates", perm: "notification.template.read", call: (c) => c.get("/v1/admin/notifications/templates") },
    { name: "edit template", perm: "notification.template.edit", call: (c) => c.put(`/v1/admin/notifications/templates/none.${t}/email`, { te: "x", en: "y" }) },
    { name: "list messages", perm: "notification.log.read", call: (c) => c.get("/v1/admin/notifications/messages?limit=1") },
    { name: "list dead letters", perm: "deadletter.read", call: (c) => c.get("/v1/admin/dead-letters?limit=1") },
    { name: "resolve dead letter", perm: "deadletter.manage", call: (c) => c.post(`/v1/admin/dead-letters/${NONE}/resolve`) },
    { name: "retry dead letter", perm: "deadletter.manage", call: (c) => c.post(`/v1/admin/dead-letters/${NONE}/retry`) },
    { name: "job status", perm: "job.read", call: (c) => c.get("/v1/admin/jobs") },
    // M3
    { name: "list appointments", perm: "appointment.read", call: (c) => c.get("/v1/appointments?limit=1") },
    { name: "check in", perm: "appointment.checkin", call: (c) => c.post(`/v1/appointments/${NONE}/check-in`) },
    { name: "bulk status", perm: "appointment.cancel", call: (c) => c.post("/v1/appointments/bulk-status", { ids: [NONE], status: "cancelled" }) },
    { name: "issue token", perm: "queue.manage", call: (c) => c.post("/v1/queue/tokens", { departmentId: NONE }) },
    { name: "call next", perm: "queue.manage", call: (c) => c.post(`/v1/queue/${NONE}/call-next`, {}) },
    { name: "search patients", perm: "patient.read", call: (c) => c.get("/v1/patients?limit=1") },
    { name: "publish content", perm: "content.publish", call: (c) => c.post(`/v1/admin/catalog/departments/${NONE}/publish`) },
    { name: "rollback content", perm: "content.publish", call: (c) => c.post(`/v1/admin/catalog/faqs/${NONE}/rollback`, {}) },
    { name: "edit catalog", perm: "catalog.edit", call: (c) => c.post("/v1/admin/catalog/service-categories", { slug: `rbac-${t}`, nameTe: "వర్గం", nameEn: "Category" }) },
    { name: "edit content", perm: "content.edit", call: (c) => c.post("/v1/admin/catalog/media", { fileId: NONE, altTe: "అ", altEn: "a", width: 1, height: 1 }) },
    // M4
    { name: "list visits", perm: "visit.read", call: (c) => c.get("/v1/visits?limit=1") },
    { name: "add note", perm: "visit.write", call: (c) => c.post(`/v1/visits/${NONE}/notes`, { body: "probe" }) },
    { name: "walk-in", perm: "appointment.checkin", call: (c) => c.post("/v1/visits/walk-in", { patientId: NONE, departmentId: NONE }) },
    { name: "lab work list", perm: "labreport.read", call: (c) => c.get("/v1/lab/orders?limit=1") },
    { name: "collect sample", perm: "lab.sample.collect", call: (c) => c.post(`/v1/lab/orders/${NONE}/samples`, { sampleType: "Blood" }) },
    { name: "enter results", perm: "lab.result.enter", call: (c) => c.post(`/v1/lab/orders/${NONE}/results`, { items: [{ labOrderItemId: NONE, values: [{ name: "a", value: "b" }] }] }) },
    { name: "verify report", perm: "labreport.verify", call: (c) => c.post(`/v1/lab/reports/${NONE}/verify`) },
    { name: "release report", perm: "labreport.release", call: (c) => c.post(`/v1/lab/reports/${NONE}/release`) },
    { name: "pharmacy orders", perm: "pharmacy.order.read", call: (c) => c.get("/v1/pharmacy/orders?limit=1") },
    { name: "receive stock", perm: "pharmacy.stock.manage", call: (c) => c.post("/v1/pharmacy/stock/receive", { medicineId: NONE, batchNo: "B1", expiryDate: "2099-01-01", qty: 1, costPaise: 1, mrpPaise: 1 }) },
    { name: "verify rx", perm: "pharmacy.rx.verify", call: (c) => c.post(`/v1/pharmacy/orders/${NONE}/verify-rx`, { approve: true }) },
    { name: "dispense", perm: "pharmacy.dispense", call: (c) => c.post(`/v1/pharmacy/orders/${NONE}/ready`) },
    { name: "list bills", perm: "bill.read", call: (c) => c.get("/v1/billing/bills?limit=1") },
    { name: "add bill line", perm: "bill.create", call: (c) => c.post(`/v1/billing/bills/${NONE}/lines`, { type: "other", description: "probe", qty: 1, unitPricePaise: 1 }) },
    { name: "counter payment", perm: "payment.record", call: (c) => c.post(`/v1/billing/bills/${NONE}/payments`, { method: "cash", amountPaise: 1 }, { "idempotency-key": `probe-${t}-${c.portal}` }) },
    { name: "refund", perm: "refund.create", call: (c) => c.post(`/v1/billing/payments/${NONE}/refunds`, { amountPaise: 1, reason: "probe" }, { "idempotency-key": `probe-r-${t}-${c.portal}` }) },
    { name: "claims", perm: "claim.manage", call: (c) => c.get("/v1/billing/claims?limit=1") },
    { name: "billing export", perm: "cashclose.perform", call: (c) => c.get("/v1/billing/export?from=2026-01-01&to=2026-01-01") },
    { name: "ambulance list", perm: "ambulance.manage", call: (c) => c.get("/v1/ambulance/requests?limit=1") },
    { name: "refer", perm: "referral.create", call: (c) => c.post("/v1/referrals", { patientName: "Matrix Probe", patientMobile: "9000000999", reason: "probe" }) },
    { name: "my referrals", perm: "referral.read.own", call: (c) => c.get("/v1/referrals/mine") },
    { name: "all referrals", perm: "referral.read", call: (c) => c.get("/v1/referrals?limit=1") },
    { name: "update referral", perm: "referral.manage", call: (c) => c.patch(`/v1/referrals/${NONE}`, { status: "accepted" }) },
    { name: "callback requests", perm: "callback.manage", call: (c) => c.get("/v1/callbacks?limit=1") },
    { name: "feedback report", perm: "feedback.read", call: (c) => c.get("/v1/feedback/report?from=2026-01-01&to=2026-01-01") },
    { name: "complaints", perm: "complaint.manage", call: (c) => c.get("/v1/feedback/complaints?limit=1") },
    { name: "blood requests", perm: "bloodbank.manage", call: (c) => c.get("/v1/bloodbank/requests") },
    { name: "admissions inbox", perm: "college.admissions.manage", call: (c) => c.get("/v1/college/admin/inbox?limit=1") },
    { name: "analytics", perm: "analytics.read", call: (c) => c.get("/v1/admin/analytics?from=2026-01-01&to=2026-01-01") },
    ...(
      [
        ["media", "image/png"],
        ["prescription", "image/jpeg"],
        ["lab_report", "application/pdf"],
        ["resume", "application/pdf"],
        ["application_document", "application/pdf"],
        ["notice", "application/pdf"],
      ] as const
    ).map(([purpose, mime]) => ({
      name: `upload ${purpose}`,
      perm: `file.upload.${purpose}` as PermissionKey,
      call: (c: Client) => c.post("/v1/files/uploads", { purpose, mime, sizeBytes: 1000, filename: "x" }),
    })),
  ];
};

const portalOf = (role: RoleKey): Portal => PORTAL_KEYS.find((p) => PORTAL_ROLES[p].includes(role) && p.startsWith("portal_"))!;

beforeAll(async () => {
  await h.start();
  h.track.settings.add(`test.${h.tag}.matrix`);
  h.track.flags.add(`TEST_${h.tag.toUpperCase()}_M`);
  existingUsername = (await h.createStaff(["lab"])).username;
  await h.db.serviceCategory.create({ data: { slug: `rbac-${h.tag}`, nameTe: "వర్గం", nameEn: "Category", mock: true } });
  for (const role of ROLE_KEYS) {
    if (role === "patient") {
      const mobile = h.uniqueMobile();
      const c = h.client("portal_patient");
      const code = await h.otpFor(c, mobile);
      const r = await c.post("/v1/auth/otp/verify", { mobile, code, portal: "portal_patient" });
      expect(r.statusCode).toBe(200);
      clients.set(role, c);
    } else {
      clients.set(role, await h.login(await h.createStaff([role]), portalOf(role)));
    }
  }
}, 120_000);
afterAll(async () => {
  h.checkLogs();
  await h.stop();
});

describe("RBAC matrix (every role x every guarded endpoint)", () => {
  const roles = [...ROLE_KEYS];
  it.each(roles)("%s", async (role) => {
    const c = clients.get(role)!;
    const allowed: string[] = [];
    const deniedNames: string[] = [];
    for (const p of probes()) {
      const r = await p.call(c);
      const expectAllowed = ROLE_PERMISSIONS[role].includes(p.perm);
      if (expectAllowed) {
        expect([401, 403], `${role} should be allowed: ${p.name} (${p.perm}) got ${r.statusCode} ${r.body}`).not.toContain(r.statusCode);
        allowed.push(p.name);
      } else {
        expect(r.statusCode, `${role} should be denied: ${p.name} (${p.perm}) got ${r.statusCode}`).toBe(403);
        expect(r.json()).toMatchObject({ code: "forbidden" });
        deniedNames.push(p.name);
      }
    }
    // Every denial left an rbac.denied audit row for this account.
    const me = (await c.get("/v1/auth/me")).json<{ userId: string }>();
    const auditDenials = await h.auditRows({ action: "rbac.denied", actorUserId: me.userId });
    expect(auditDenials.length).toBe(deniedNames.length);
    // Sanity: super_admin is allowed everything, referrer nothing on this list.
    if (role === "super_admin") expect(deniedNames).toEqual([]);
    if (role === "referrer") expect(allowed).toEqual(["refer", "my referrals"]);
    if (role === "admin") expect(deniedNames).toEqual(["export audit"]);
    if (role === "reception") expect(allowed).toEqual(expect.arrayContaining(["list appointments", "check in", "issue token", "search patients"]));
    if (role === "content_editor") expect(allowed).toEqual(expect.arrayContaining(["publish content", "edit catalog", "edit content"]));
    if (role === "patient") expect(allowed).toEqual(["upload prescription"]);
    // Viewer: every probe it passes is a read (GET).
    if (role === "viewer") for (const name of allowed) expect(probes().find((p) => p.name === name)!.call.toString(), name).toMatch(/c\.get\(/);
  });

  it("probes every permission any route checks (parsed from the route sources + file policy)", () => {
    const routesDir = fileURLToPath(new URL("../src/routes/", import.meta.url));
    const inRoutes = new Set<string>();
    for (const f of readdirSync(routesDir)) {
      for (const m of readFileSync(`${routesDir}${f}`, "utf8").matchAll(/requirePermission\("([a-z_.]+)"\)/g)) inRoutes.add(m[1]!);
    }
    for (const p of Object.values(FILE_POLICY)) if (p.upload) inRoutes.add(p.upload);
    const probed = new Set<string>(probes().map((p) => p.perm));
    expect(inRoutes.size).toBeGreaterThanOrEqual(25);
    expect([...inRoutes].filter((p) => !probed.has(p))).toEqual([]);
  });
});
