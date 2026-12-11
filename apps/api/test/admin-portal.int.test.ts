/**
 * Admin portal (owner's admin spec, 2026-11-16): the roles it admits, the demo second-step code
 * (development only), the Viewer role, and the sidebar badge counts.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Harness } from "./harness.ts";

const h = new Harness("adminportal");
const demo = new Harness("admindemo", { demoOtp: "123456" });

beforeAll(async () => {
  await h.start();
  await demo.start();
}, 120_000);
afterAll(async () => {
  h.checkLogs();
  demo.checkLogs();
  await h.stop();
  await demo.stop();
});

describe("who may sign in to the admin portal", () => {
  it("content editor, admin, super admin, front desk (reception), lab and viewer may; doctor and patient may not", async () => {
    for (const role of ["content_editor", "admin", "super_admin", "reception", "lab", "viewer"] as const) {
      const c = await h.login(await h.createStaff([role]), "portal_admin");
      const me = (await c.get("/v1/auth/me")).json<{ roles: string[] }>();
      expect(me.roles, role).toEqual([role]);
    }
    const doc = await h.createStaff(["doctor"]);
    const r = await h.client("portal_admin").post("/v1/auth/login", { identifier: doc.username, password: doc.password, portal: "portal_admin" });
    expect(r.statusCode).toBe(403);
  });
});

describe("demo second-step code (development only)", () => {
  it("asks for the code after a right password, returns the demo code, and signs in only with it", async () => {
    const u = await demo.createStaff(["content_editor"]);
    const c = demo.client("portal_admin");
    const first = await c.post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_admin" });
    expect(first.statusCode, first.body).toBe(401);
    expect(first.json()).toMatchObject({ code: "totp_required", details: { demoCode: "123456" } });
    const wrong = await c.post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_admin", totp: "000000" });
    expect([401, 403]).toContain(wrong.statusCode);
    expect(wrong.json().code).not.toBe("totp_required");
    const ok = await c.post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_admin", totp: "123456" });
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it("a wrong password never reveals the code; other portals and production have no demo step", async () => {
    const u = await demo.createStaff(["reception"]);
    const bad = await demo.client("portal_admin").post("/v1/auth/login", { identifier: u.username, password: "x-wrong-pass", portal: "portal_admin" });
    expect(bad.statusCode).toBe(401);
    expect(JSON.stringify(bad.json())).not.toContain("123456");
    // The reception portal is not the admin portal: password only.
    expect((await demo.client("portal_reception").post("/v1/auth/login", { identifier: u.username, password: u.password, portal: "portal_reception" })).statusCode).toBe(200);
    // Without demo mode (h: demoOtp null, as in production) the admin portal needs only the password.
    const v = await h.createStaff(["viewer"]);
    expect((await h.client("portal_admin").post("/v1/auth/login", { identifier: v.username, password: v.password, portal: "portal_admin" })).statusCode).toBe(200);
  });
});

describe("sidebar badges", () => {
  it("counts only the sections the user may open", async () => {
    const t = h.tag;
    await h.db.callbackRequest.create({ data: { refCode: `CB-${t}`, kind: "contact", name: "Badge Test", mobile: "9000000001", locale: "en", consentAt: new Date(), mock: true } });
    const admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
    const all = (await admin.get("/v1/admin/badges")).json<Record<string, number>>();
    expect(Object.keys(all).sort()).toEqual(["ambulance", "appointments", "callbacks", "feedback", "reports", "testOrders"]);
    expect(all.callbacks).toBeGreaterThanOrEqual(1);

    const editor = await h.login(await h.createStaff(["content_editor"]), "portal_admin");
    expect((await editor.get("/v1/admin/badges")).json()).toEqual({}); // content only: no action queues

    const desk = await h.login(await h.createStaff(["reception"]), "portal_admin");
    expect(Object.keys((await desk.get("/v1/admin/badges")).json()).sort()).toEqual(["ambulance", "appointments", "callbacks", "feedback", "testOrders"]);

    const lab = await h.login(await h.createStaff(["lab"]), "portal_admin");
    expect(Object.keys((await lab.get("/v1/admin/badges")).json()).sort()).toEqual(["reports", "testOrders"]);

    const viewer = await h.login(await h.createStaff(["viewer"]), "portal_admin");
    expect(Object.keys((await viewer.get("/v1/admin/badges")).json()).sort()).toEqual(["ambulance", "appointments", "callbacks", "feedback", "reports", "testOrders"]);

    expect((await h.client("portal_admin").get("/v1/admin/badges")).statusCode).toBe(401);
  });

  it("the staff list (kind=staff) leaves out patient-only accounts", async () => {
    const admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
    const staffUser = await h.createStaff(["viewer"]);
    const patient = await h.createStaff(["patient"]);
    const all: { id: string; roles: string[] }[] = [];
    let cursor: string | null = null;
    do {
      const page: { items: { id: string; roles: string[] }[]; nextCursor: string | null } = (await admin.get(`/v1/admin/users?kind=staff&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`)).json();
      all.push(...page.items);
      cursor = page.nextCursor;
    } while (cursor);
    expect(all.some((u) => u.id === staffUser.id)).toBe(true);
    expect(all.some((u) => u.id === patient.id)).toBe(false);
    expect(all.every((u) => u.roles.some((r) => r !== "patient"))).toBe(true);
    const patients = (await admin.get(`/v1/admin/users?kind=patient&limit=100`)).json<{ items: { roles: string[] }[] }>().items;
    expect(patients.every((u) => u.roles.every((r) => r === "patient"))).toBe(true);
  });

  it("viewer cannot change anything it can see", async () => {
    const viewer = await h.login(await h.createStaff(["viewer"]), "portal_admin");
    expect((await viewer.get("/v1/admin/users?limit=1")).statusCode).toBe(200);
    expect((await viewer.get("/v1/admin/audit?limit=1")).statusCode).toBe(200);
    expect((await viewer.post("/v1/admin/users", { username: `v${h.tag}`, displayName: "No", password: "Pw-abcdefgh1234", roles: ["viewer"] })).statusCode).toBe(403);
    expect((await viewer.put("/v1/admin/flags/ENABLE_ONLINE_PHARMACY", { enabled: true })).statusCode).toBe(403);
  });
});

describe("content screens (doctors, departments)", () => {
  it("a viewer reads the admin catalogue, timetables and media but cannot save, publish or hide", async () => {
    const t = h.tag;
    const editor = await h.login(await h.createStaff(["content_editor"]), "portal_admin");
    const dep = await editor.post("/v1/admin/catalog/departments", { slug: `vw-${t}`, nameTe: "విభాగం", nameEn: `Viewer Dept ${t}`, summaryTe: "సారాంశం", summaryEn: "Summary", categoryKey: "medical" });
    expect(dep.statusCode, dep.body).toBe(201);
    const id = dep.json<{ id: string }>().id;

    const viewer = await h.login(await h.createStaff(["viewer"]), "portal_admin");
    const list = await viewer.get("/v1/admin/catalog/departments?limit=100");
    expect(list.statusCode, list.body).toBe(200);
    const item = await viewer.get(`/v1/admin/catalog/departments/${id}`);
    expect(item.statusCode).toBe(200);
    expect(item.json<{ draft: { data: { nameEn: string } } }>().draft.data.nameEn).toBe(`Viewer Dept ${t}`);
    for (const p of ["schedules", "leaves", "media"]) expect((await viewer.get(`/v1/admin/catalog/${p}`)).statusCode, p).toBe(200);

    const body = { slug: `vw-${t}`, nameTe: "మార్పు", nameEn: "Changed", summaryTe: "సారాంశం", summaryEn: "Summary", categoryKey: "medical" };
    expect((await viewer.put(`/v1/admin/catalog/departments/${id}/draft`, body)).statusCode).toBe(403);
    expect((await viewer.post("/v1/admin/catalog/departments", { ...body, slug: `vw2-${t}` })).statusCode).toBe(403);
    expect((await viewer.post(`/v1/admin/catalog/departments/${id}/publish`)).statusCode).toBe(403);
    expect((await viewer.post(`/v1/admin/catalog/departments/${id}/archive`)).statusCode).toBe(403);
    // A role with neither content permission still cannot read the catalogue.
    const lab = await h.login(await h.createStaff(["lab"]), "portal_admin");
    expect((await lab.get("/v1/admin/catalog/departments?limit=1")).statusCode).toBe(403);
  });

  it("a row that went live without the editor (seed) opens with its live data, and its first edit can be rolled back", async () => {
    const t = h.tag;
    const editor = await h.login(await h.createStaff(["content_editor"]), "portal_admin");
    const row = await h.db.department.create({
      data: { slug: `seed-${t}`, nameTe: "విత్తన విభాగం", nameEn: `Seeded ${t}`, summaryTe: "సారాంశం", summaryEn: "Original summary", categoryKey: "medical", status: "published", publishedAt: new Date("2026-01-01T00:00:00Z"), mock: true },
    });
    const first = (await editor.get(`/v1/admin/catalog/departments/${row.id}`)).json<{ live: { summaryEn: string } | null; versions: unknown[] }>();
    expect(first.live?.summaryEn).toBe("Original summary");
    expect(first.versions).toEqual([]);

    const body = { slug: `seed-${t}`, nameTe: "విత్తన విభాగం", nameEn: `Seeded ${t}`, summaryTe: "సారాంశం", summaryEn: "Edited summary", categoryKey: "medical" };
    const saved = await editor.put(`/v1/admin/catalog/departments/${row.id}/draft`, body);
    expect(saved.statusCode, saved.body).toBe(200);
    expect(saved.json<{ versions: { version: number; status: string }[] }>().versions.map((v) => [v.version, v.status])).toEqual([
      [2, "draft"],
      [1, "published"],
    ]);
    expect((await editor.post(`/v1/admin/catalog/departments/${row.id}/publish`)).statusCode).toBe(200);
    const pub = h.client("web_hospital");
    expect((await pub.get(`/v1/public/departments/seed-${t}`)).json<{ summaryEn: string }>().summaryEn).toBe("Edited summary");

    const back = await editor.post(`/v1/admin/catalog/departments/${row.id}/rollback`, { toVersion: 1 });
    expect(back.statusCode, back.body).toBe(200);
    expect((await pub.get(`/v1/public/departments/seed-${t}`)).json<{ summaryEn: string }>().summaryEn).toBe("Original summary");
    const audit = await h.db.auditLog.findFirst({ where: { entityId: row.id, action: "catalog.departments.baseline" } });
    expect(audit).not.toBeNull();
  });

  it("a content editor (no price permission) can create a doctor at the default fee, but not set a fee", async () => {
    const t = h.tag;
    const admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
    const dep = (await admin.post("/v1/admin/catalog/departments", { slug: `fee-${t}`, nameTe: "విభాగం", nameEn: `Fee Dept ${t}`, summaryTe: "సారాంశం", summaryEn: "Summary", categoryKey: "medical" })).json<{ id: string }>().id;
    const editor = await h.login(await h.createStaff(["content_editor"]), "portal_admin");
    const doc = { slug: `dr-fee-${t}`, nameTe: "డాక్టర్", nameEn: `Dr Fee ${t}`, qualificationsTe: "ఎంబీబీఎస్", qualificationsEn: "MBBS", departmentIds: [dep], primaryDepartmentId: dep };
    const created = await editor.post("/v1/admin/catalog/doctors", doc);
    expect(created.statusCode, created.body).toBe(201);
    const id = created.json<{ id: string }>().id;
    expect((await editor.post(`/v1/admin/catalog/doctors/${id}/publish`)).statusCode).toBe(200); // fee unchanged from the default
    expect((await editor.put(`/v1/admin/catalog/doctors/${id}/draft`, { ...doc, consultationFeePaise: 50_000 })).statusCode).toBe(403);
    expect((await editor.post("/v1/admin/catalog/doctors", { ...doc, slug: `dr-fee2-${t}`, consultationFeePaise: 50_000 })).statusCode).toBe(403);
    expect((await admin.put(`/v1/admin/catalog/doctors/${id}/draft`, { ...doc, consultationFeePaise: 50_000 })).statusCode).toBe(200);
  });

  it("only editors and publishers get a draft's preview link; editing a leave works", async () => {
    const t = h.tag;
    const editor = await h.login(await h.createStaff(["content_editor"]), "portal_admin");
    const id = (await editor.post("/v1/admin/catalog/departments", { slug: `pv-${t}`, nameTe: "విభాగం", nameEn: `Preview ${t}`, summaryTe: "సారాంశం", summaryEn: "Summary", categoryKey: "medical" })).json<{ id: string }>().id;
    expect((await editor.get(`/v1/admin/catalog/departments/${id}`)).json<{ draft: { previewToken: string } }>().draft.previewToken).not.toBe("");
    const viewer = await h.login(await h.createStaff(["viewer"]), "portal_admin");
    expect((await viewer.get(`/v1/admin/catalog/departments/${id}`)).json<{ draft: { previewToken: string } }>().draft.previewToken).toBe("");

    const admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
    const docId = (await h.db.doctor.findFirstOrThrow({ select: { id: true } })).id;
    const leave = await admin.post("/v1/admin/catalog/leaves", { doctorId: docId, startsAt: "2031-03-01T03:30:00.000Z", endsAt: "2031-03-01T07:30:00.000Z" });
    expect(leave.statusCode, leave.body).toBe(201);
    const lid = leave.json<{ id: string }>().id;
    const upd = await admin.put(`/v1/admin/catalog/leaves/${lid}`, { doctorId: docId, startsAt: "2031-03-01T03:30:00.000Z", endsAt: "2031-03-02T07:30:00.000Z", reasonTe: "సెలవు", reasonEn: "Leave" });
    expect(upd.statusCode, upd.body).toBe(200);
    expect(upd.json<{ endsAt: string }>().endsAt).toBe("2031-03-02T07:30:00.000Z");
    expect((await admin.delete(`/v1/admin/catalog/leaves/${lid}`)).statusCode).toBe(200);
  });

  it("media rows carry the public image URL (none for an upload that is not usable)", async () => {
    const t = h.tag;
    const editor = await h.login(await h.createStaff(["content_editor"]), "portal_admin");
    const ok = await h.db.fileObject.create({ data: { bucket: h.env.S3_BUCKET_PUBLIC, key: `media/${t}/ok one.jpg`, mime: "image/jpeg", sizeBytes: 100, sha256: "b".repeat(64), purpose: "media", uploadedAt: new Date(), avStatus: "not_scanned" } });
    const created = await editor.post("/v1/admin/catalog/media", { fileId: ok.id, altTe: "ఫోటో", altEn: "Photo", width: 800, height: 1000 });
    expect(created.statusCode, created.body).toBe(201);
    const row = created.json<{ id: string; url: string | null }>();
    expect(row.url).toMatch(new RegExp(`/${h.env.S3_BUCKET_PUBLIC}/media/${t}/ok%20one\\.jpg$`));

    const bad = await h.db.fileObject.create({ data: { bucket: h.env.S3_BUCKET_PUBLIC, key: `media/${t}/bad.jpg`, mime: "image/jpeg", sizeBytes: 100, sha256: "c".repeat(64), purpose: "media", uploadedAt: new Date(), avStatus: "not_scanned" } });
    const badRow = await h.db.mediaAsset.create({ data: { fileId: bad.id, altTe: "అ", altEn: "a", width: 1, height: 1, mock: true } });
    await h.db.fileObject.update({ where: { id: bad.id }, data: { avStatus: "infected" } });

    const items = (await editor.get("/v1/admin/catalog/media")).json<{ items: { id: string; url: string | null }[] }>().items;
    expect(items.find((m) => m.id === row.id)?.url).toBe(row.url);
    expect(items.find((m) => m.id === badRow.id)?.url).toBeNull();
  });
});
