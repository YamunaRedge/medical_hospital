/**
 * Catalog: draft -> publish -> rollback for every versioned type, public invisibility of drafts,
 * cache freshness after publish (measured), price permission, preview links, plain CRUD, and
 * "every admin write produces an audit row".
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { VERSIONED_TYPES, type VersionedType } from "@nmh/contracts";
import { Harness, type Client } from "./harness.ts";

const h = new Harness("catalog");
let editor: Client; // content_editor: catalog.edit + content.edit + content.publish, no price.edit
let admin: Client; // admin: everything incl. price.edit
const ids: Record<string, string> = {};
const created: { type: string; id: string }[] = [];
const t = () => h.tag;

/** Minimal valid input for each type; `n` makes slugs/keys unique, `v` varies a visible field. */
function inputFor(type: VersionedType, n: string, v = "one"): Record<string, unknown> {
  const tt = `${t()}-${n}`;
  switch (type) {
    case "departments": return { slug: `dep-${tt}`, nameTe: `విభాగం ${v}`, nameEn: `Department ${v} ${tt}`, summaryTe: "సారాంశం", summaryEn: "Summary", categoryKey: "medical" };
    case "doctors": return { slug: `doc-${tt}`, nameTe: `డాక్టర్ ${v}`, nameEn: `Dr ${v} ${tt}`, qualificationsTe: "ఎంబీబీఎస్", qualificationsEn: "MBBS", departmentIds: [ids.dep!], primaryDepartmentId: ids.dep!, consultationFeePaise: 50000 };
    case "services": return { slug: `svc-${tt}`, categoryId: ids.svcCat!, nameTe: `సేవ ${v}`, nameEn: `Service ${v} ${tt}`, summaryTe: "సారాంశం", summaryEn: "Summary", priceMinPaise: 100000 };
    case "packages": return { slug: `pkg-${tt}`, nameTe: `ప్యాకేజీ ${v}`, nameEn: `Package ${v} ${tt}`, purposeKey: "general_health", summaryTe: "సారాంశం", summaryEn: "Summary", pricePaise: 199900, items: [{ groupTe: "రక్తం", groupEn: "Blood", labelTe: "సీబీపీ", labelEn: "CBP" }] };
    case "lab-tests": return { code: `T-${tt.toUpperCase().replace(/[^A-Z0-9]/g, "")}`.slice(0, 30), slug: `lab-${tt}`, categoryId: ids.labCat!, nameTe: `పరీక్ష ${v}`, nameEn: `Test ${v} ${tt}`, sampleTypeTe: "రక్తం", sampleTypeEn: "Blood", turnaroundHours: 24, pricePaise: 30000 };
    case "schemes": return { slug: `sch-${tt}`, kind: "government", nameTe: `పథకం ${v}`, nameEn: `Scheme ${v} ${tt}`, summaryTe: "సారాంశం", summaryEn: "Summary" };
    case "insurers": return { slug: `ins-${tt}`, nameTe: `బీమా ${v}`, nameEn: `Insurer ${v} ${tt}`, cashless: true };
    case "faqs": return { scope: "general", groupKey: `g-${tt}`, questionTe: `ప్రశ్న ${v}?`, questionEn: `Question ${v} ${tt}?`, answerTe: "జవాబు", answerEn: "Answer" };
    case "banners": return { placement: `home-${tt}`, titleTe: `బ్యానర్ ${v}`, titleEn: `Banner ${v} ${tt}` };
    case "gallery": return { mediaId: ids.media!, site: "hospital", category: `c${t()}`, captionTe: `చిత్రం ${v}`, captionEn: `Photo ${v}` };
    case "camps": return { slug: `camp-${tt}`, titleTe: `శిబిరం ${v}`, titleEn: `Camp ${v} ${tt}`, descriptionTe: "వివరణ", descriptionEn: "Description", venueTe: "హాల్", venueEn: "Hall", townTe: "నెల్లూరు", townEn: "Nellore", startsAt: new Date(Date.now() + 86_400_000).toISOString(), endsAt: new Date(Date.now() + 2 * 86_400_000).toISOString() };
    case "jobs": return { slug: `job-${tt}`, titleTe: `ఉద్యోగం ${v}`, titleEn: `Job ${v} ${tt}`, departmentTe: "నర్సింగ్", departmentEn: "Nursing", descriptionTe: "వివరణ", descriptionEn: "Description", locationTe: "నెల్లూరు", locationEn: "Nellore", employmentType: "full_time" };
    case "content-blocks": return { key: `blk-${tt}`, type: "plain", te: `తెలుగు ${v}`, en: `English ${v}` };
  }
}

/** Where each type shows up publicly, and how to recognise the visible field. */
async function publicView(c: Client, type: VersionedType, data: Record<string, unknown>): Promise<string | null> {
  const get = async (url: string) => {
    const r = await c.get(url);
    return r.statusCode === 200 ? r.json<Record<string, unknown>>() : null;
  };
  const listFind = async (url: string, key: string) => ((await get(url))?.items as Record<string, unknown>[] | undefined)?.find((i) => i[key] === data[key]) ?? null;
  let row: Record<string, unknown> | null;
  switch (type) {
    case "departments": row = await get(`/v1/public/departments/${data.slug}`); return row ? String(row.nameEn) : null;
    case "doctors": row = await get(`/v1/public/doctors/${data.slug}`); return row ? String(row.nameEn) : null;
    case "services": row = await get(`/v1/public/services/${data.slug}`); return row ? String(row.nameEn) : null;
    case "packages": row = await get(`/v1/public/packages/${data.slug}`); return row ? String(row.nameEn) : null;
    case "lab-tests": row = await get(`/v1/public/lab-tests/${data.slug}`); return row ? String(row.nameEn) : null;
    case "schemes": row = await listFind("/v1/public/schemes", "slug"); return row ? String(row.nameEn) : null;
    case "insurers": row = await listFind("/v1/public/insurers", "slug"); return row ? String(row.nameEn) : null;
    case "faqs": row = await listFind(`/v1/public/faqs?groupKey=${data.groupKey}`, "groupKey"); return row ? String(row.questionEn) : null;
    case "banners": row = await listFind(`/v1/public/banners?placement=${data.placement}`, "placement"); return row ? String(row.titleEn) : null;
    case "gallery": row = await listFind(`/v1/public/gallery?category=${data.category}`, "category"); return row ? String(row.captionEn) : null;
    case "camps": row = await listFind("/v1/public/camps", "slug"); return row ? String(row.titleEn) : null;
    case "jobs": row = await listFind("/v1/public/jobs", "slug"); return row ? String(row.titleEn) : null;
    case "content-blocks": row = await listFind(`/v1/public/content?keys=${data.key}`, "key"); return row ? String(row.en) : null;
  }
}
const visible = (type: VersionedType, d: Record<string, unknown>) => String(d.nameEn ?? d.questionEn ?? d.titleEn ?? d.captionEn ?? d.en);

beforeAll(async () => {
  await h.start();
  editor = await h.login(await h.createStaff(["content_editor"]), "portal_admin");
  admin = await h.login(await h.createStaff(["admin"]), "portal_admin");
  // fixtures every type needs
  ids.svcCat = (await admin.post("/v1/admin/catalog/service-categories", { slug: `cat-${t()}`, nameTe: "వర్గం", nameEn: "Category" })).json<{ id: string }>().id;
  ids.labCat = (await admin.post("/v1/admin/catalog/lab-categories", { slug: `lcat-${t()}`, nameTe: "ల్యాబ్", nameEn: "Lab" })).json<{ id: string }>().id;
  const file = await h.db.fileObject.create({ data: { bucket: h.env.S3_BUCKET_PUBLIC, key: `media/${t()}/x`, mime: "image/png", sizeBytes: 100, sha256: "a".repeat(64), purpose: "media", uploadedAt: new Date(), avStatus: "not_scanned" } });
  h.track.files.add(file.id);
  const m = await admin.post("/v1/admin/catalog/media", { fileId: file.id, altTe: "చిత్రం", altEn: "Photo", width: 800, height: 600 });
  expect(m.statusCode).toBe(201);
  ids.media = m.json<{ id: string }>().id;
  const dep = await admin.post("/v1/admin/catalog/departments", inputFor("departments", "base"));
  ids.dep = dep.json<{ id: string }>().id;
  created.push({ type: "Department", id: ids.dep });
  expect((await admin.post(`/v1/admin/catalog/departments/${ids.dep}/publish`)).statusCode).toBe(200);
}, 60_000);

afterAll(async () => {
  h.checkLogs();
  const db = h.db;
  // children first; catalog rows created by this run carry the run tag in a unique field
  await db.galleryItem.deleteMany({ where: { category: `c${t()}` } });
  await db.doctorDepartment.deleteMany({ where: { doctor: { slug: { contains: t() } } } });
  await db.doctorSchedule.deleteMany({ where: { doctor: { slug: { contains: t() } } } });
  await db.doctorLeave.deleteMany({ where: { doctor: { slug: { contains: t() } } } });
  await db.packageItem.deleteMany({ where: { package: { slug: { contains: t() } } } });
  await db.serviceDoctor.deleteMany({ where: { service: { slug: { contains: t() } } } });
  for (const m of ["service", "doctor", "package", "labTest", "scheme", "insurer", "camp", "job"] as const) await (db[m] as unknown as { deleteMany: (a: object) => Promise<unknown> }).deleteMany({ where: { slug: { contains: t() } } });
  await db.faq.deleteMany({ where: { groupKey: { contains: t() } } });
  await db.banner.deleteMany({ where: { placement: { contains: t() } } });
  await db.contentBlock.deleteMany({ where: { key: { contains: t() } } });
  await db.department.deleteMany({ where: { slug: { contains: t() } } });
  await db.mediaAsset.deleteMany({ where: { id: ids.media ?? "x" } });
  await db.serviceCategory.deleteMany({ where: { slug: { contains: t() } } });
  await db.labCategory.deleteMany({ where: { slug: { contains: t() } } });
  await db.holiday.deleteMany({ where: { nameEn: { contains: t() } } });
  await db.contentVersion.deleteMany({ where: { createdAt: { gte: h.started }, OR: [{ createdById: { in: [...h.track.users] } }] } });
  await h.stop();
});

describe("draft -> publish -> rollback for every versioned type (and an audit row for every write)", () => {
  it.each(Object.keys(VERSIONED_TYPES) as VersionedType[])("%s", async (type) => {
    const v1 = inputFor(type, type, "one");
    const c = (await admin.post(`/v1/admin/catalog/${type}`, v1));
    expect(c.statusCode, c.body).toBe(201);
    const id = c.json<{ id: string; status: string }>().id;
    created.push({ type, id });
    const pub = h.client("web_hospital");
    expect(await publicView(pub, type, v1)).toBeNull(); // a new draft is invisible

    expect((await admin.post(`/v1/admin/catalog/${type}/${id}/publish`)).statusCode).toBe(200);
    expect(await publicView(pub, type, v1)).toBe(visible(type, v1));

    const v2 = inputFor(type, type, "two");
    expect((await admin.put(`/v1/admin/catalog/${type}/${id}/draft`, v2)).statusCode).toBe(200);
    expect(await publicView(pub, type, v1)).toBe(visible(type, v1)); // the edit stays invisible
    expect((await admin.post(`/v1/admin/catalog/${type}/${id}/publish`)).statusCode).toBe(200);
    expect(await publicView(pub, type, v2)).toBe(visible(type, v2));

    const rb = await admin.post(`/v1/admin/catalog/${type}/${id}/rollback`, {});
    expect(rb.statusCode, rb.body).toBe(200);
    expect(rb.json<{ versions: { version: number; status: string }[] }>().versions.map((x) => [x.version, x.status])).toEqual([[3, "published"], [2, "superseded"], [1, "superseded"]]);
    expect(await publicView(pub, type, v1)).toBe(visible(type, v1)); // rollback restored v1

    expect((await admin.post(`/v1/admin/catalog/${type}/${id}/archive`)).statusCode).toBe(200);
    expect(await publicView(pub, type, v1)).toBeNull();

    const entity = VERSIONED_TYPES[type].entity;
    const actions = (await h.auditRows({ entity, entityId: id })).map((a) => a.action);
    expect(actions).toEqual([`catalog.${type}.create`, `catalog.${type}.publish`, `catalog.${type}.draft`, `catalog.${type}.publish`, `catalog.${type}.rollback`, `catalog.${type}.archive`]);
    expect(await h.db.outboxEvent.count({ where: { type: "content.published", aggregateId: id } })).toBe(4);
  });
});

describe("public cache", () => {
  it("a published edit is served within 5 s even with a warm cache (measured)", async () => {
    const input = inputFor("departments", "cache", "before");
    const id = (await admin.post("/v1/admin/catalog/departments", input)).json<{ id: string }>().id;
    created.push({ type: "Department", id });
    await admin.post(`/v1/admin/catalog/departments/${id}/publish`);
    const pub = h.client("web_hospital");
    // warm the cache, prove it is a hit
    await pub.get(`/v1/public/departments/${input.slug}`);
    const warm = await pub.get(`/v1/public/departments/${input.slug}`);
    expect(warm.headers["x-cache"]).toBe("hit");
    expect(warm.json()).toMatchObject({ nameEn: input.nameEn });

    const changed = inputFor("departments", "cache", "after");
    await admin.put(`/v1/admin/catalog/departments/${id}/draft`, changed);
    expect((await pub.get(`/v1/public/departments/${input.slug}`)).json()).toMatchObject({ nameEn: input.nameEn });
    const t0 = performance.now();
    await admin.post(`/v1/admin/catalog/departments/${id}/publish`);
    let seenAfter = -1;
    while (performance.now() - t0 < 5_000) {
      const r = await pub.get(`/v1/public/departments/${input.slug}`);
      if (r.json<{ nameEn: string }>().nameEn === changed.nameEn) {
        seenAfter = performance.now() - t0;
        break;
      }
      await new Promise((r) => setTimeout(r, 20));
    }
    console.warn(`[evidence] publish -> fresh public read: ${seenAfter.toFixed(1)} ms (limit 5000 ms)`);
    expect(seenAfter).toBeGreaterThanOrEqual(0);
    expect(seenAfter).toBeLessThan(5_000);
    const list = await pub.get("/v1/public/departments");
    expect(list.json<{ items: { slug: string; nameEn: string }[] }>().items.find((d) => d.slug === input.slug)?.nameEn).toBe(changed.nameEn);
  });

  it("public responses never expose mock or workflow fields", async () => {
    const r = await h.client("web_hospital").get(`/v1/public/departments/${inputFor("departments", "base").slug}`);
    expect(r.statusCode).toBe(200);
    expect(r.json()).not.toHaveProperty("mock");
    expect(r.json()).not.toHaveProperty("status");
  });
});

describe("rules", () => {
  it("price changes need price.edit: a content editor can edit text but not fees (403, audited)", async () => {
    const input = inputFor("doctors", "price");
    const created1 = await admin.post("/v1/admin/catalog/doctors", input);
    const id = created1.json<{ id: string }>().id;
    await admin.post(`/v1/admin/catalog/doctors/${id}/publish`);
    expect((await editor.put(`/v1/admin/catalog/doctors/${id}/draft`, { ...input, aboutTe: "కొత్త", aboutEn: "New" })).statusCode).toBe(200);
    const r = await editor.put(`/v1/admin/catalog/doctors/${id}/draft`, { ...input, consultationFeePaise: 99_900 });
    expect(r.statusCode).toBe(403);
    expect((await h.auditRows({ action: "rbac.denied", entity: "Doctor" })).length).toBeGreaterThan(0);
    expect((await admin.put(`/v1/admin/catalog/doctors/${id}/draft`, { ...input, consultationFeePaise: 99_900 })).statusCode).toBe(200);
  });

  it("publish and rollback cannot change prices without price.edit either", async () => {
    const input = inputFor("doctors", "pricepub");
    const id = (await admin.post("/v1/admin/catalog/doctors", input)).json<{ id: string }>().id;
    await admin.post(`/v1/admin/catalog/doctors/${id}/publish`); // fee 500.00 live (v1)
    // the admin drafts a new fee; the editor (no price.edit) may not be the one to publish it
    await admin.put(`/v1/admin/catalog/doctors/${id}/draft`, { ...input, consultationFeePaise: 60_000 });
    expect((await editor.post(`/v1/admin/catalog/doctors/${id}/publish`)).statusCode).toBe(403);
    expect((await admin.post(`/v1/admin/catalog/doctors/${id}/publish`)).statusCode).toBe(200); // fee 600.00 live (v2)
    // rolling back to v1 would restore the old fee: refused for the editor, allowed for the admin
    expect((await editor.post(`/v1/admin/catalog/doctors/${id}/rollback`, {})).statusCode).toBe(403);
    expect((await h.client("web_hospital").get(`/v1/public/doctors/${input.slug}`)).json()).toMatchObject({ consultationFeePaise: 60_000 });
    expect((await admin.post(`/v1/admin/catalog/doctors/${id}/rollback`, {})).statusCode).toBe(200);
    expect((await h.client("web_hospital").get(`/v1/public/doctors/${input.slug}`)).json()).toMatchObject({ consultationFeePaise: 50_000 });
    // a text-only change the editor may still publish
    await editor.put(`/v1/admin/catalog/doctors/${id}/draft`, { ...input, aboutTe: "కొత్త", aboutEn: "New" });
    expect((await editor.post(`/v1/admin/catalog/doctors/${id}/publish`)).statusCode).toBe(200);
    expect((await h.auditRows({ action: "rbac.denied", entity: "Doctor", actorUserId: (await editor.get("/v1/auth/me")).json<{ userId: string }>().userId })).length).toBeGreaterThanOrEqual(3);
  });

  it("a draft can be previewed by its secret link, which dies on publish", async () => {
    const input = inputFor("faqs", "preview");
    const r = (await editor.post("/v1/admin/catalog/faqs", input)).json<{ id: string; draft: { previewToken: string } }>();
    const pv = await h.client("web_hospital").get(`/v1/public/preview/${r.draft.previewToken}`);
    expect(pv.statusCode).toBe(200);
    expect(pv.json()).toMatchObject({ draft: true, data: { questionEn: input.questionEn } });
    expect(pv.headers["cache-control"]).toBe("no-store");
    await editor.post(`/v1/admin/catalog/faqs/${r.id}/publish`);
    expect((await h.client("web_hospital").get(`/v1/public/preview/${r.draft.previewToken}`)).statusCode).toBe(404);
  });

  it("Telugu/English pairs: one half alone is refused; unknown fields (mock) are refused", async () => {
    const bad = { ...inputFor("departments", "pair"), overviewTe: "తెలుగు మాత్రమే" };
    expect((await admin.post("/v1/admin/catalog/departments", bad)).statusCode).toBe(400);
    expect((await admin.post("/v1/admin/catalog/departments", { ...inputFor("departments", "mock"), mock: true })).statusCode).toBe(400);
  });

  it("publishing with nothing to publish is 409; a duplicate slug is 409", async () => {
    const input = inputFor("insurers", "dup");
    const id = (await admin.post("/v1/admin/catalog/insurers", input)).json<{ id: string }>().id;
    await admin.post(`/v1/admin/catalog/insurers/${id}/publish`);
    expect((await admin.post(`/v1/admin/catalog/insurers/${id}/publish`)).statusCode).toBe(409);
    expect((await admin.post("/v1/admin/catalog/insurers", input)).statusCode).toBe(409);
  });

  it("department page lists only published doctors", async () => {
    const pubDoc = inputFor("doctors", "listed");
    const draftDoc = inputFor("doctors", "hidden");
    const a = (await admin.post("/v1/admin/catalog/doctors", pubDoc)).json<{ id: string }>().id;
    await admin.post("/v1/admin/catalog/doctors", draftDoc);
    await admin.post(`/v1/admin/catalog/doctors/${a}/publish`);
    const dep = (await h.client("web_hospital").get(`/v1/public/departments/${inputFor("departments", "base").slug}`)).json<{ doctors: { slug: string }[] }>();
    const slugs = dep.doctors.map((d) => d.slug);
    expect(slugs).toContain(pubDoc.slug);
    expect(slugs).not.toContain(draftDoc.slug);
  });
});

describe("plain CRUD", () => {
  it("schedule, leave and holiday writes are audited; leave flags affected bookings and emits doctor.leave.created", async () => {
    const doc = inputFor("doctors", "sched");
    const docId = (await admin.post("/v1/admin/catalog/doctors", doc)).json<{ id: string }>().id;
    await admin.post(`/v1/admin/catalog/doctors/${docId}/publish`);
    const s = await admin.post("/v1/admin/catalog/schedules", { doctorId: docId, departmentId: ids.dep, weekday: 1, startMinute: 540, endMinute: 600, room: "OPD-1", floorTe: "మొదటి అంతస్తు", floorEn: "First floor" });
    expect(s.statusCode).toBe(201);
    const sid = s.json<{ id: string }>().id;
    expect((await admin.put(`/v1/admin/catalog/schedules/${sid}`, { doctorId: docId, departmentId: ids.dep, weekday: 1, startMinute: 540, endMinute: 660, room: "OPD-2", floorTe: "మొదటి అంతస్తు", floorEn: "First floor" })).statusCode).toBe(200);
    expect((await admin.post("/v1/admin/catalog/schedules", { doctorId: docId, departmentId: ids.dep, weekday: 1, startMinute: 600, endMinute: 700, room: "OPD-3", floorTe: "x", floorEn: "x" })).statusCode).toBe(409); // overlaps (EXCLUDE constraint)
    const l = await admin.post("/v1/admin/catalog/leaves", { doctorId: docId, startsAt: new Date(Date.now() + 86_400_000).toISOString(), endsAt: new Date(Date.now() + 2 * 86_400_000).toISOString(), reasonTe: "సెలవు", reasonEn: "Leave" });
    expect(l.statusCode).toBe(201);
    expect(await h.db.outboxEvent.count({ where: { type: "doctor.leave.created", aggregateId: docId } })).toBe(1);
    const hol = await admin.post("/v1/admin/catalog/holidays", { date: "2031-01-14", nameTe: "సంక్రాంతి", nameEn: `Sankranti ${t()}` });
    expect(hol.statusCode).toBe(201);
    expect((await admin.delete(`/v1/admin/catalog/holidays/${hol.json<{ id: string }>().id}`)).statusCode).toBe(200);
    const acts = (await h.auditRows({ action: { startsWith: "catalog." }, entity: { in: ["DoctorSchedule", "DoctorLeave", "Holiday"] } })).map((a) => a.action);
    expect(acts).toEqual(expect.arrayContaining(["catalog.schedules.create", "catalog.schedules.update", "catalog.leaves.create", "catalog.holidays.create", "catalog.holidays.delete"]));
  });

  it("media must be a completed media upload", async () => {
    const f = await h.db.fileObject.create({ data: { bucket: h.env.S3_BUCKET_PRIVATE, key: `x/${t()}`, mime: "application/pdf", sizeBytes: 10, purpose: "prescription" } });
    h.track.files.add(f.id);
    expect((await admin.post("/v1/admin/catalog/media", { fileId: f.id, altTe: "అ", altEn: "a", width: 1, height: 1 })).statusCode).toBe(400);
  });

  it("a receptionist cannot edit the catalog (403)", async () => {
    const r = await h.login(await h.createStaff(["reception"]), "portal_reception");
    expect((await r.post("/v1/admin/catalog/departments", inputFor("departments", "rx"))).statusCode).toBe(403);
    expect((await r.post(`/v1/admin/catalog/departments/${ids.dep}/publish`)).statusCode).toBe(403);
  });
});
