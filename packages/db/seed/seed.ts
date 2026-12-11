/**
 * MOCK seed (BUILD_PROMPT §9): realistic Nellore-area SAMPLE data at the stated volumes, with
 * mock = true on every row so `purge-mock` can remove it all before launch.
 *
 *   pnpm db:seed            (scripts/seed.ps1)   -- refuses NODE_ENV=production
 *
 * - Deterministic: a fixed PRNG seed gives the same data every run.
 * - Purges existing MOCK rows first (purge.ts), then inserts. It runs as the schema owner
 *   (MIGRATION_DATABASE_URL): the app and jobs logins cannot insert MOCK rows (DB guard).
 * - The prototype's sample data (reference/hospital-prototype.html) comes first.
 * - Demo staff accounts share one password (SEED_DEMO_PASSWORD, default below). It is a MOCK
 *   credential for the local demo only; the purge removes these accounts.
 * - Prints the counts it created.
 */
import { createCipheriv, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { hash, type Algorithm } from "@node-rs/argon2";
import { PrismaClient, type Prisma } from "@prisma/client";
import {
  ANALYTE_TE, ANALYTES, BRAND_PREFIXES, BRAND_SUFFIXES, BRAND_TE, COURSES, DEPARTMENTS, FAQ_TEMPLATES, FIRST_NAMES, INITIALS, INSURERS, rng, SALTS, SAMPLE_TYPES,
  SCHEMES, SERVICE_CATEGORIES, SERVICES, slugify, SURNAMES, TEST_CATEGORIES, TOWNS,
} from "./data.ts";
import { DEMO_SVGS, DESIGNATION, departmentContent, doctorContent, packageContent, PUBLIC_SETTINGS, QUALIFICATION_TE, serviceContent } from "./content.ts";
import { SITE_PAGES } from "./pages.ts";
import { purgeMock } from "./purge.ts";

export const DEFAULT_DEMO_PASSWORD = "Demo-Narayana-2026"; // MOCK, local demo only (documented in README)

/** One MOCK demo account per staff role (super_admin and viewer added for the admin portal, 2026-11-16). */
export const DEMO_STAFF_ROLES = ["reception", "doctor", "lab", "pharmacist", "billing", "referrer", "content_editor", "admin", "super_admin", "viewer"] as const;
export const demoStaffUser = (role: string) => {
  const u = `demo.${role.replace("_", "")}`;
  return { username: u, email: `${u}@nmh.local`, displayName: `Demo ${role.replace("_", " ")} (MOCK)` };
};
const root = fileURLToPath(new URL("../../../", import.meta.url));

export interface SeedEnv {
  ownerUrl: string;
  jobsUrl: string;
  s3?: { endpoint: string; region: string; accessKeyId: string; secretAccessKey: string; bucket: string };
  cipher: { keyId: string; key: Buffer };
  demoPassword: string;
}

export function seedEnvFromProcess(): SeedEnv {
  const envFile = `${root}.env`;
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (process.env.NODE_ENV === "production") throw new Error("seed: refusing to run with NODE_ENV=production (MOCK data never goes to production)");
  const need = (k: string) => {
    const v = process.env[k];
    if (!v) throw new Error(`seed: ${k} is not set (see .env.example)`);
    return v;
  };
  const key = Buffer.from(need("FIELD_ENCRYPTION_KEY"), "base64");
  if (key.length !== 32) throw new Error("seed: FIELD_ENCRYPTION_KEY must be 32 bytes (base64)");
  return {
    ownerUrl: need("MIGRATION_DATABASE_URL"),
    jobsUrl: need("JOBS_DATABASE_URL"),
    s3: process.env.S3_ENDPOINT
      ? { endpoint: need("S3_ENDPOINT"), region: need("S3_REGION"), accessKeyId: need("S3_ACCESS_KEY"), secretAccessKey: need("S3_SECRET_KEY"), bucket: need("S3_BUCKET_PUBLIC") }
      : undefined,
    cipher: { keyId: need("FIELD_ENCRYPTION_KEY_ID"), key },
    demoPassword: process.env.SEED_DEMO_PASSWORD || DEFAULT_DEMO_PASSWORD,
  };
}

/** Same ciphertext format as the API's FieldCipher (v1.<keyId>.<iv>.<tag>.<data>). */
function encrypt(c: SeedEnv["cipher"], plaintext: string, aad: string): string {
  const iv = randomBytes(12);
  const x = createCipheriv("aes-256-gcm", c.key, iv);
  x.setAAD(Buffer.from(aad));
  const data = Buffer.concat([x.update(plaintext, "utf8"), x.final()]);
  return ["v1", c.keyId, iv.toString("base64url"), x.getAuthTag().toString("base64url"), data.toString("base64url")].join(".");
}

const id = () => randomUUID();
const R = (rupees: number) => Math.round(rupees * 100);
const DAY = 86_400_000;
const istMidnightUtc = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 5.5 * 3600_000);
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export interface SeedCounts {
  [table: string]: number;
}

export async function seed(env: SeedEnv, opts: { log?: (s: string) => void; now?: Date } = {}): Promise<SeedCounts> {
  const log = opts.log ?? ((s: string) => process.stdout.write(`${s}\n`));
  const now = opts.now ?? new Date();
  const r = rng(20261104);
  const code = (prefix: string, n: number) => `${prefix}${Array.from({ length: n }, () => ALPHA[r.int(0, ALPHA.length - 1)]).join("")}`;
  const proto = JSON.parse(readFileSync(fileURLToPath(new URL("./prototype-data.json", import.meta.url)), "utf8")) as {
    departments: { id: string; te: string; en: string }[];
    doctors: { n: string; d: string; y: number[]; t: string }[];
    packages: { te: string; en: string; p: number; ti: string; ei: string }[];
    testimonials: { n: string; t: string; tt: string; te: string; en: string }[];
    tests: { id: string; n: string; cat: string; p: number; tat: string; fast: number }[];
    medicines: { id: string; n: string; pack: string; cat: string; p: number; rx: number; stock: number }[];
  };

  log("Purging existing MOCK rows ...");
  const purged = await purgeMock(env.jobsUrl, log);
  const blockedCatalog = Object.keys(purged.blocked).filter((t) => ["Department", "Doctor", "LabTest", "Package", "Medicine", "Service", "Course", "User"].includes(t));
  if (blockedCatalog.length) {
    throw new Error(`seed: MOCK ${blockedCatalog.join(", ")} rows are still referenced by real records, so they cannot be replaced. Use a fresh database (.\\scripts\\reset.ps1 -Force) to re-seed.`);
  }

  const db = new PrismaClient({ datasourceUrl: env.ownerUrl });
  const counts: SeedCounts = {};
  const put = async <T>(table: string, rows: T[], create: (rows: T[]) => Promise<unknown>) => {
    for (let i = 0; i < rows.length; i += 1000) await create(rows.slice(i, i + 1000));
    counts[table] = (counts[table] ?? 0) + rows.length;
  };

  try {
    // ------------------------------------------------------------ settings and staff
    const settings: Prisma.SettingCreateManyInput[] = [
      { key: "phones.emergency", value: "108", isPublic: true, mock: true },
      { key: "phones.reception", value: "0861-2300000 (sample)", isPublic: true, mock: true },
      { key: "phones.ambulance", value: "0861-2300108 (sample)", isPublic: true, mock: true },
      { key: "phones.ambulance_duty", value: "9000000108", isPublic: false, mock: true },
      { key: "timings.opd", value: { te: "సోమ-శని ఉదయం 9 - సాయంత్రం 5 (నమూనా)", en: "Mon-Sat 9 am - 5 pm (sample)" }, isPublic: true, mock: true },
      ...PUBLIC_SETTINGS.map(([key, value]) => ({ key, value: value as Prisma.InputJsonValue, isPublic: true, mock: true })),
    ];
    await put("Setting", settings, (rows) => db.setting.createMany({ data: rows, skipDuplicates: true }));

    const passwordHash = await hash(env.demoPassword, { algorithm: 2 as Algorithm, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
    const roles = new Map((await db.role.findMany({ select: { id: true, key: true } })).map((x) => [x.key, x.id]));
    if (roles.size === 0) throw new Error("seed: roles are missing; start the API once (it syncs RBAC) or run the bootstrap");
    const staffRoles = DEMO_STAFF_ROLES;
    const missing = staffRoles.filter((r) => !roles.has(r));
    if (missing.length) throw new Error(`seed: roles missing (${missing.join(", ")}); start the API once so it syncs RBAC`);
    const staff: Record<string, string> = {};
    for (const role of staffRoles) {
      const u = await db.user.create({ data: { id: id(), ...demoStaffUser(role), passwordHash, preferredLocale: "en", mock: true, roles: { create: [{ roleId: roles.get(role)! }] } } });
      staff[role] = u.id;
    }
    counts.User = staffRoles.length;

    // ------------------------------------------------------------ media (gallery slots use the real photos as placeholders)
    const photos = [
      { file: "assets/photos/building-front.webp", mime: "image/webp", w: 3840, h: 2880, te: "ఆసుపత్రి భవనం", en: "Hospital building" },
      { file: "assets/photos/dental-camp-mobile-unit.jpg", mime: "image/jpeg", w: 1200, h: 675, te: "దంత శిబిరం మొబైల్ యూనిట్", en: "Dental camp mobile unit" },
    ];
    const s3 = env.s3 ? new S3Client({ endpoint: env.s3.endpoint, region: env.s3.region, forcePathStyle: true, credentials: { accessKeyId: env.s3.accessKeyId, secretAccessKey: env.s3.secretAccessKey } }) : null;
    const media: string[] = [];
    const files: Prisma.FileObjectCreateManyInput[] = [];
    const assets: Prisma.MediaAssetCreateManyInput[] = [];
    for (let i = 0; i < 30; i++) {
      const p = photos[i % photos.length]!;
      const body = readFileSync(`${root}${p.file}`);
      const fileId = id();
      const key = `media/seed/${fileId}${p.mime === "image/webp" ? ".webp" : ".jpg"}`;
      if (s3) await s3.send(new PutObjectCommand({ Bucket: env.s3!.bucket, Key: key, Body: body, ContentType: p.mime }));
      files.push({ id: fileId, bucket: env.s3?.bucket ?? "nmh-public", key, mime: p.mime, originalName: p.file.split("/").pop()!, sizeBytes: body.length, purpose: "media", avStatus: "not_scanned", uploadedAt: now, mock: true });
      const mediaId = id();
      assets.push({ id: mediaId, fileId, altTe: `${p.te} (నమూనా ఫోటో)`, altEn: `${p.en} (sample photo)`, width: p.w, height: p.h, category: "gallery", mock: true });
      media.push(mediaId);
    }
    // Drawn placeholders (assets/demo): doctor portraits and line-art illustrations for departments/services.
    const svgMedia = (name: string, category: string, te: string, en: string) => {
      const body = readFileSync(`${root}assets/demo/${name}.svg`);
      const fileId = id();
      const key = `media/seed/${fileId}.svg`;
      files.push({ id: fileId, bucket: env.s3?.bucket ?? "nmh-public", key, mime: "image/svg+xml", originalName: `${name}.svg`, sizeBytes: body.length, purpose: "media", avStatus: "not_scanned", uploadedAt: now, mock: true });
      const mediaId = id();
      assets.push({ id: mediaId, fileId, altTe: `${te} (నమూనా చిత్రం)`, altEn: `${en} (sample image)`, width: 600, height: 600, category, mock: true });
      return { mediaId, key, body };
    };
    const doctorMedia = DEMO_SVGS.doctors.map((n) => svgMedia(n, "doctor", "డాక్టర్ ఫోటో", "Doctor photo"));
    const illustrationMedia = DEMO_SVGS.services.map((n) => svgMedia(n, "illustration", "విభాగం చిత్రం", "Department illustration"));
    if (s3) for (const m of [...doctorMedia, ...illustrationMedia]) await s3.send(new PutObjectCommand({ Bucket: env.s3!.bucket, Key: m.key, Body: m.body, ContentType: "image/svg+xml" }));
    const buildingMedia = media[0]!;
    await put("FileObject", files, (rows) => db.fileObject.createMany({ data: rows }));
    await put("MediaAsset", assets, (rows) => db.mediaAsset.createMany({ data: rows }));
    await put("GalleryItem", media.map((m, i) => ({ id: id(), mediaId: m, site: i % 5 === 4 ? "college" : "hospital", category: ["campus", "wards", "camps", "equipment"][i % 4]!, captionTe: "నమూనా ఫోటో - తర్వాత మార్చండి", captionEn: "Sample photo - replace later", sortOrder: i, status: "published" as const, publishedAt: now, mock: true })), (rows) => db.galleryItem.createMany({ data: rows }));

    // ------------------------------------------------------------ departments, doctors, timetables
    const deptIds = new Map<string, string>();
    const depts: Prisma.DepartmentCreateManyInput[] = DEPARTMENTS.map(([slug, en, te, cat], i) => {
      const did = id();
      deptIds.set(slug, did);
      const c = departmentContent(en, te, cat);
      return { id: did, slug, nameEn: en, nameTe: te, summaryEn: `${en}: consultations, diagnosis and treatment (sample text).`, summaryTe: `${te}: సంప్రదింపులు, నిర్ధారణ మరియు చికిత్స (నమూనా వివరణ).`, categoryKey: cat, featured: i < 12, sortOrder: i,
        overviewEn: c.overviewEn, overviewTe: c.overviewTe, conditions: c.conditions, technology: c.technology, heroMediaId: i % 3 === 0 ? buildingMedia : illustrationMedia[i % illustrationMedia.length]!.mediaId, opdPhone: `0861-23${String(10 + i).padStart(4, "0")} (sample)`, status: "published", publishedAt: now, mock: true };
    });
    await put("Department", depts, (rows) => db.department.createMany({ data: rows }));
    const protoDept: Record<string, string> = { card: "cardiology", gen: "general-medicine", orth: "orthopaedics", obg: "obstetrics-gynaecology", paed: "paediatrics", surg: "general-surgery", ent: "ent", eye: "ophthalmology" };
    const deptOrder = DEPARTMENTS.map((d) => d[0]);

    const faqs: Prisma.FaqCreateManyInput[] = [];
    DEPARTMENTS.forEach(([slug, en, te], di) => {
      const n = 6 + (di % 3); // 6 to 8 per department
      for (let k = 0; k < n; k++) {
        const [qe, ae, qt, at] = FAQ_TEMPLATES[(di + k) % FAQ_TEMPLATES.length]!;
        faqs.push({ id: id(), scope: "department", groupKey: slug, departmentId: deptIds.get(slug)!, questionEn: `${en}: ${qe}`, answerEn: ae, questionTe: `${te}: ${qt}`, answerTe: at, sortOrder: k, status: "published", publishedAt: now, mock: true });
      }
    });
    for (let k = 0; k < 60; k++) {
      const [qe, ae, qt, at] = FAQ_TEMPLATES[k % FAQ_TEMPLATES.length]!;
      const group = ["booking", "billing", "visiting", "reports", "schemes", "general"][k % 6]!;
      faqs.push({ id: id(), scope: "general", groupKey: group, questionEn: k < FAQ_TEMPLATES.length ? qe : `${qe} (${group}, ${Math.floor(k / FAQ_TEMPLATES.length) + 1})`, answerEn: ae, questionTe: k < FAQ_TEMPLATES.length ? qt : `${qt} (${Math.floor(k / FAQ_TEMPLATES.length) + 1})`, answerTe: at, sortOrder: k, status: "published", publishedAt: now, mock: true });
    }
    await put("Faq", faqs, (rows) => db.faq.createMany({ data: rows }));

    type Doc = { id: string; slug: string; nameEn: string; deptSlug: string; days: number[]; start: number; end: number; fee: number };
    const docs: Doc[] = [];
    const usedSlugs = new Set<string>();
    const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
    for (const d of proto.doctors) {
      const [a, b] = d.t.split(/[–-]/).map((x) => x.trim()) as [string, string];
      const slug = slugify(d.n);
      usedSlugs.add(slug);
      docs.push({ id: id(), slug, nameEn: d.n, deptSlug: protoDept[d.d] ?? "general-medicine", days: d.y, start: mins(a), end: mins(b), fee: R(r.pick([300, 400, 500, 600])) });
    }
    while (docs.length < 60) {
      const [fe] = r.pick(FIRST_NAMES);
      const [se] = r.pick(SURNAMES);
      const name = `Dr. ${r.pick(INITIALS)} ${fe} ${se}`;
      const slug = slugify(name);
      if (usedSlugs.has(slug)) continue;
      usedSlugs.add(slug);
      const deptSlug = deptOrder[docs.length % deptOrder.length]!;
      const start = r.pick([9 * 60, 10 * 60, 14 * 60, 16 * 60]);
      docs.push({ id: id(), slug, nameEn: name, deptSlug, days: r.pick([[1, 2, 3, 4, 5, 6], [1, 3, 5], [2, 4, 6], [1, 2, 3, 4, 5], [0, 2, 4, 6]]), start, end: start + r.pick([180, 240, 180]), fee: R(r.pick([300, 400, 500, 600, 700, 800])) });
    }
    const teName = (en: string) => {
      const parts = en.replace("Dr. ", "").split(" ");
      const map = new Map([...FIRST_NAMES, ...SURNAMES]);
      return `డా. ${parts.map((p) => map.get(p) ?? p).join(" ")}`;
    };
    const deptByslug = new Map(DEPARTMENTS.map(([slug, en, te]) => [slug, { en, te }]));
    await put(
      "Doctor",
      docs.map((d, i) => {
        const designationEn = r.pick(["Consultant", "Senior Consultant", "Associate Consultant"]);
        const qualificationsEn = r.pick(["MBBS, MD", "MBBS, MS", "MBBS, DNB", "MBBS, MD, DM", "MBBS, MS, MCh"]);
        const years = r.int(4, 30);
        const nameTe = teName(d.nameEn);
        const dept = deptByslug.get(d.deptSlug)!;
        return {
          id: d.id, slug: d.slug, nameEn: d.nameEn, nameTe, designationEn, designationTe: DESIGNATION[designationEn]!, gender: (/Devi|Lakshmi|Padmavathi|Sujatha|Anitha|Madhavi|Kalyani|Swathi|Bhavani|Sravani|Divya|Haritha|Revathi|Usha|Deepika|Keerthi/.test(d.nameEn) ? "female" : "male") as "female" | "male",
          qualificationsEn, qualificationsTe: QUALIFICATION_TE[qualificationsEn]!, experienceYears: years, consultationFeePaise: d.fee, featured: i < 12, sortOrder: i, status: "published" as const, publishedAt: now, mock: true,
          photoMediaId: doctorMedia[i % doctorMedia.length]!.mediaId,
          ...doctorContent({ nameEn: d.nameEn, nameTe, deptEn: dept.en, deptTe: dept.te, years, pick: (a) => r.pick(a), n: i }),
        };
      }),
      (rows) => db.doctor.createMany({ data: rows }),
    );
    await db.doctorDepartment.createMany({ data: docs.map((d) => ({ doctorId: d.id, departmentId: deptIds.get(d.deptSlug)!, isPrimary: true })) });
    // Head of department: the first doctor of each department.
    for (const [slug, did] of deptIds) {
      const hod = docs.find((d) => d.deptSlug === slug);
      if (hod) await db.department.update({ where: { id: did }, data: { hodDoctorId: hod.id } });
    }
    counts.DoctorDepartment = docs.length;
    const schedules: Prisma.DoctorScheduleCreateManyInput[] = [];
    docs.forEach((d, i) => {
      for (const w of d.days) schedules.push({ id: id(), doctorId: d.id, departmentId: deptIds.get(d.deptSlug)!, weekday: w, startMinute: d.start, endMinute: d.end, room: `OPD-${100 + i}`, floorEn: i % 2 ? "Ground floor" : "First floor", floorTe: i % 2 ? "గ్రౌండ్ ఫ్లోర్" : "మొదటి అంతస్తు", slotMinutes: 15, maxTokens: Math.floor((d.end - d.start) / 15), mock: true });
    });
    await put("DoctorSchedule", schedules, (rows) => db.doctorSchedule.createMany({ data: rows }));
    await put("Holiday", [{ id: id(), date: new Date(`${now.getUTCFullYear()}-12-25T00:00:00Z`), nameEn: "Christmas (sample)", nameTe: "క్రిస్మస్ (నమూనా)", emergencyOnly: true, mock: true }], (rows) => db.holiday.createMany({ data: rows, skipDuplicates: true }));

    // ------------------------------------------------------------ services (120)
    const catIds = new Map<string, string>();
    await put("ServiceCategory", SERVICE_CATEGORIES.map(([slug, en, te], i) => {
      const cid = id();
      catIds.set(slug, cid);
      return { id: cid, slug, nameEn: en, nameTe: te, sortOrder: i, mock: true };
    }), (rows) => db.serviceCategory.createMany({ data: rows }));
    const services: Prisma.ServiceCreateManyInput[] = [];
    const svcSlugs = new Set<string>();
    const catFor = (n: string) => (/scan|X-ray|Echo|test|EEG|study|Doppler|Mammography|audiometry|Ultrasound|monitoring|screening/i.test(n) ? "diagnostics" : /surgery|ectomy|replacement|repair|implantation|plasty|TURP|URSL|FESS|CABG|fixation|removal/i.test(n) ? "surgeries" : /therapy|dialysis|rehabilitation|Chemotherapy|Counselling|peel/i.test(n) ? "therapies" : /clinic|care|programme|Vaccination|service|bank|collection/i.test(n) ? "care-programmes" : "procedures");
    for (const [slug, list] of Object.entries(SERVICES)) {
      for (const n of list) {
        const s = slugify(n);
        if (svcSlugs.has(s)) continue;
        svcSlugs.add(s);
        const lo = r.pick([500, 1500, 5000, 15000, 40000, 90000]);
        services.push({ id: id(), slug: s, categoryId: catIds.get(catFor(n))!, departmentId: deptIds.get(slug)!, nameEn: n, nameTe: `${n} (సేవ)`, summaryEn: `${n} at Narayana Hospital (sample description).`, summaryTe: `నారాయణ హాస్పిటల్‌లో ${n} (నమూనా వివరణ).`, priceMinPaise: R(lo), priceMaxPaise: R(lo * 2), sortOrder: services.length, featured: services.length < 10, status: "published", publishedAt: now, mock: true,
          ...serviceContent(n), heroMediaId: illustrationMedia[services.length % illustrationMedia.length]!.mediaId,
          procedureChips: list.filter((x) => x !== n).slice(0, 5).map((x) => ({ te: x, en: x })) });
      }
    }
    for (let k = 0; services.length < 120; k++) {
      const dslug = deptOrder[k % deptOrder.length]!;
      const n = `${DEPARTMENTS.find((d) => d[0] === dslug)![1]} follow-up consultation`;
      const s = slugify(n);
      if (svcSlugs.has(s)) continue;
      svcSlugs.add(s);
      services.push({ id: id(), slug: s, categoryId: catIds.get("care-programmes")!, departmentId: deptIds.get(dslug)!, nameEn: n, nameTe: `${DEPARTMENTS.find((d) => d[0] === dslug)![2]} తదుపరి సంప్రదింపు`, summaryEn: `Review visit in ${dslug.replace(/-/g, " ")} (sample).`, summaryTe: "తదుపరి సందర్శన (నమూనా).", priceMinPaise: R(300), priceMaxPaise: R(600), sortOrder: services.length, status: "published", publishedAt: now, mock: true });
    }
    await put("Service", services, (rows) => db.service.createMany({ data: rows }));
    await db.serviceDoctor.createMany({ data: services.flatMap((s) => docs.filter((d) => deptIds.get(d.deptSlug) === s.departmentId).slice(0, 2).map((d) => ({ serviceId: s.id!, doctorId: d.id }))), skipDuplicates: true });

    // ------------------------------------------------------------ lab tests (300) and packages (40)
    const labCat = new Map<string, string>();
    await put("LabCategory", TEST_CATEGORIES.map(([slug, en, te], i) => {
      const cid = id();
      labCat.set(slug, cid);
      return { id: cid, slug, nameEn: en, nameTe: te, sortOrder: i, mock: true };
    }), (rows) => db.labCategory.createMany({ data: rows }));
    const protoCat: Record<string, string> = { Blood: "blood", Sugar: "biochemistry", Thyroid: "hormones", Kidney: "biochemistry", Liver: "biochemistry", Heart: "cardiac", Urine: "urine-stool", Scan: "imaging", Infection: "infection", Vitamins: "biochemistry", Hormones: "hormones" };
    type Test = { id: string; nameEn: string; cat: string; price: number; tat: number; fasting: number | null };
    const tests: Test[] = [];
    const testNames = new Set<string>();
    const addTest = (nameEn: string, cat: string, price: number, tat: number, fasting: number | null) => {
      if (testNames.has(nameEn.toLowerCase())) return;
      testNames.add(nameEn.toLowerCase());
      tests.push({ id: id(), nameEn, cat, price, tat, fasting });
    };
    for (const t of proto.tests) addTest(t.n, protoCat[t.cat] ?? "biochemistry", R(t.p), /same/i.test(t.tat) ? 6 : /next/i.test(t.tat) ? 24 : 48, t.fast ? 10 : null);
    for (const [cat, names] of Object.entries(ANALYTES)) for (const n of names) addTest(n, cat, R(r.pick([120, 180, 250, 350, 450, 600, 900, 1200, 1800, 2500])), cat === "imaging" ? 4 : r.pick([6, 12, 24, 48]), /fasting|lipid|post-prandial/i.test(n) ? 10 : null);
    const parts: [string, string[]][] = [
      ["X-ray", ["skull", "cervical spine", "lumbar spine", "dorsal spine", "pelvis", "knee", "shoulder", "hand", "foot", "ankle", "elbow", "wrist", "hip", "abdomen", "PNS (sinuses)"]],
      ["Ultrasound", ["KUB", "breast", "scrotum", "neck", "soft tissue", "transvaginal", "follicular study"]],
      ["CT", ["chest", "PNS", "spine", "KUB", "angiography", "neck", "temporal bone"]],
      ["MRI", ["cervical spine", "lumbar spine", "knee", "shoulder", "abdomen", "pelvis", "angiography"]],
    ];
    for (const [modality, list] of parts) for (const p of list) addTest(`${modality} ${p}`, "imaging", R(modality === "X-ray" ? 350 : modality === "Ultrasound" ? 900 : modality === "CT" ? 3500 : 6500), 4, null);
    const statable = tests.filter((t) => t.cat !== "imaging" && t.tat >= 6);
    for (let i = 0; tests.length < 300 && i < statable.length * 2; i++) {
      const t = statable[i % statable.length]!;
      addTest(i < statable.length ? `${t.nameEn} (STAT, 2 hours)` : `${t.nameEn} (home collection)`, t.cat, i < statable.length ? Math.round(t.price * 1.5) : t.price + R(100), i < statable.length ? 2 : t.tat + 6, t.fasting);
    }
    await put("LabTest", tests.slice(0, 300).map((t, i) => ({
      id: t.id, code: `LT${String(i + 1).padStart(4, "0")}`, slug: slugify(t.nameEn).slice(0, 70) || `test-${i}`, categoryId: labCat.get(t.cat)!, nameEn: t.nameEn, nameTe: `${t.nameEn} - ${ANALYTE_TE[t.cat]}`,
      sampleTypeEn: SAMPLE_TYPES[t.cat]![0], sampleTypeTe: SAMPLE_TYPES[t.cat]![1], fastingHours: t.fasting, preparationEn: t.fasting ? `Fast for ${t.fasting} hours (water is fine).` : null, preparationTe: t.fasting ? `${t.fasting} గంటలు ఉపవాసం (నీళ్లు తాగవచ్చు).` : null,
      turnaroundHours: t.tat, pricePaise: t.price, status: "published" as const, publishedAt: now, mock: true,
    })), (rows) => db.labTest.createMany({ data: rows }));
    const liveTests = tests.slice(0, 300);

    const pkgNames: [string, string, string][] = [
      ...proto.packages.map((p) => [p.en, p.te, "general_health"] as [string, string, string]),
      ["Diabetes care package", "మధుమేహ సంరక్షణ ప్యాకేజీ", "diabetes"], ["Heart check package", "గుండె పరీక్ష ప్యాకేజీ", "heart"], ["Women's wellness", "మహిళల ఆరోగ్యం", "women"], ["Senior citizen package", "వృద్ధుల ప్యాకేజీ", "senior"],
      ["Thyroid package", "థైరాయిడ్ ప్యాకేజీ", "thyroid"], ["Kidney care package", "మూత్రపిండాల ప్యాకేజీ", "kidney"], ["Liver care package", "కాలేయ ప్యాకేజీ", "liver"], ["Fever panel", "జ్వర పరీక్షల ప్యాకేజీ", "fever"],
      ["Pre-marital check", "వివాహ ముందు పరీక్షలు", "premarital"], ["Antenatal package", "గర్భిణీ పరీక్షల ప్యాకేజీ", "pregnancy"], ["Child health package", "పిల్లల ఆరోగ్య ప్యాకేజీ", "child"], ["Executive health check", "ఎగ్జిక్యూటివ్ హెల్త్ చెకప్", "executive"],
      ["Bone health package", "ఎముకల ఆరోగ్య ప్యాకేజీ", "bone"], ["Vitamin profile", "విటమిన్ ప్రొఫైల్", "vitamins"], ["Arthritis panel", "కీళ్ల నొప్పుల ప్యాకేజీ", "arthritis"], ["Pre-operative package", "శస్త్రచికిత్స ముందు పరీక్షలు", "preop"],
    ];
    while (pkgNames.length < 40) {
      const base = pkgNames[pkgNames.length % 19]!;
      pkgNames.push([`${base[0]} plus`, `${base[1]} ప్లస్`, base[2]]);
    }
    const pkgRows: Prisma.PackageCreateManyInput[] = [];
    const pkgItems: Prisma.PackageItemCreateManyInput[] = [];
    const pkgSlugs = new Set<string>();
    pkgNames.slice(0, 40).forEach(([en, te, purpose], i) => {
      let slug = slugify(en);
      while (pkgSlugs.has(slug)) slug = `${slug}-${i}`;
      pkgSlugs.add(slug);
      const items = r.sample(liveTests.filter((t) => t.cat !== "imaging"), r.int(5, 12));
      const sum = items.reduce((a, t) => a + t.price, 0);
      const price = i < proto.packages.length ? R(proto.packages[i]!.p) : Math.round((sum * 0.7) / 100) * 100;
      const pid = id();
      pkgRows.push({ id: pid, slug, nameEn: en, nameTe: te, purposeKey: purpose, summaryEn: i < proto.packages.length ? proto.packages[i]!.ei : `${items.length} tests (sample package).`, summaryTe: i < proto.packages.length ? proto.packages[i]!.ti : `${items.length} పరీక్షలు (నమూనా ప్యాకేజీ).`, pricePaise: price, mrpPaise: Math.max(price, sum), reportHours: 24, featured: i < 6, sortOrder: i, status: "published", publishedAt: now, mock: true, ...packageContent(en, items.some((t) => t.fasting)), heroMediaId: illustrationMedia[i % illustrationMedia.length]!.mediaId });
      items.forEach((t, k) => pkgItems.push({ id: id(), packageId: pid, labTestId: t.id, groupEn: TEST_CATEGORIES.find((c) => c[0] === t.cat)![1], groupTe: TEST_CATEGORIES.find((c) => c[0] === t.cat)![2], sortOrder: k }));
    });
    await put("Package", pkgRows, (rows) => db.package.createMany({ data: rows }));
    await put("PackageItem", pkgItems, (rows) => db.packageItem.createMany({ data: rows }));

    // ------------------------------------------------------------ schemes, insurers, camps, jobs, testimonials
    await put("Scheme", SCHEMES.map(([slug, en, te, kind], i) => ({ id: id(), slug, kind, nameEn: en, nameTe: te, summaryEn: `${en}: cashless treatment for eligible patients (sample text).`, summaryTe: `${te}: అర్హులైన రోగులకు నగదు రహిత చికిత్స (నమూనా).`, helpdeskPhone: `0861-23001${String(i).padStart(2, "0")} (sample)`, sortOrder: i, status: "published" as const, publishedAt: now, mock: true })), (rows) => db.scheme.createMany({ data: rows }));
    await put("Insurer", INSURERS.map(([slug, en, te], i) => ({ id: id(), slug, nameEn: en, nameTe: te, sortOrder: i, status: "published" as const, publishedAt: now, mock: true })), (rows) => db.insurer.createMany({ data: rows }));
    await put("Camp", Array.from({ length: 12 }, (_, i) => {
      const [town, townTe] = TOWNS[i % TOWNS.length]!;
      const start = new Date(istMidnightUtc(new Date(now.getTime() + (i - 3) * 7 * DAY)).getTime() + 9 * 3600_000);
      const kind = ["Free eye camp", "Diabetes screening camp", "Dental camp", "Women's health camp"][i % 4]!;
      const kindTe = ["ఉచిత కంటి శిబిరం", "మధుమేహ పరీక్షల శిబిరం", "దంత శిబిరం", "మహిళల ఆరోగ్య శిబిరం"][i % 4]!;
      return { id: id(), slug: `${slugify(kind)}-${slugify(town)}-${i + 1}`, titleEn: `${kind} - ${town}`, titleTe: `${kindTe} - ${townTe}`, descriptionEn: `${kind} by Narayana Hospital (sample event).`, descriptionTe: `నారాయణ హాస్పిటల్ ${kindTe} (నమూనా).`, venueEn: "Zilla Parishad High School (sample)", venueTe: "జిల్లా పరిషత్ ఉన్నత పాఠశాల (నమూనా)", townEn: town, townTe, startsAt: start, endsAt: new Date(start.getTime() + 6 * 3600_000), capacity: 200, mediaId: media[1], status: "published" as const, publishedAt: now, mock: true };
    }), (rows) => db.camp.createMany({ data: rows }));
    const jobTitles: [string, string, string, string][] = [["Staff Nurse", "స్టాఫ్ నర్స్", "Nursing", "నర్సింగ్"], ["Lab Technician", "ల్యాబ్ టెక్నీషియన్", "Laboratory", "ల్యాబ్"], ["Pharmacist", "ఫార్మసిస్ట్", "Pharmacy", "ఫార్మసీ"], ["Front Office Executive", "ఫ్రంట్ ఆఫీస్ ఎగ్జిక్యూటివ్", "Front office", "ఫ్రంట్ ఆఫీస్"], ["Radiographer", "రేడియోగ్రాఫర్", "Radiology", "రేడియాలజీ"]];
    await put("Job", Array.from({ length: 25 }, (_, i) => {
      const [en, te, de, dt] = jobTitles[i % jobTitles.length]!;
      return { id: id(), slug: `${slugify(en)}-${i + 1}`, titleEn: en, titleTe: te, departmentEn: de, departmentTe: dt, descriptionEn: `${en} for the ${de.toLowerCase()} team (sample opening).`, descriptionTe: `${dt} విభాగంలో ${te} (నమూనా ఖాళీ).`, locationEn: "Nellore", locationTe: "నెల్లూరు", employmentType: (i % 5 === 4 ? "contract" : "full_time") as "contract" | "full_time", openings: r.int(1, 6), closesAt: new Date(now.getTime() + (20 + i) * DAY), status: "published" as const, publishedAt: now, mock: true };
    }), (rows) => db.job.createMany({ data: rows }));
    await put("Testimonial", proto.testimonials.map((t, i) => ({ id: id(), displayNameEn: `${t.n}, ${t.t}`, displayNameTe: `${t.n}, ${t.tt}`, quoteEn: t.en, quoteTe: t.te, consentGiven: true, consentRef: `MOCK-CONSENT-${i + 1}`, sortOrder: i, status: "published" as const, publishedAt: now, mock: true })), (rows) => db.testimonial.createMany({ data: rows }));

    // ------------------------------------------------------------ information pages (M6): Page + ContentBlock text
    const pageIds = new Map(SITE_PAGES.map((p) => [p.key, id()]));
    await put("Page", SITE_PAGES.map((p) => ({ id: pageIds.get(p.key)!, key: p.key, site: "hospital", titleEn: p.titleEn, titleTe: p.titleTe, status: "published" as const, publishedAt: now, mock: true })), (rows) => db.page.createMany({ data: rows }));
    await put("ContentBlock", SITE_PAGES.flatMap((p) => p.blocks.map((b, i) => ({ id: id(), key: b.key, pageId: pageIds.get(p.key)!, type: b.type, te: b.te, en: b.en, sortOrder: i, status: "published" as const, publishedAt: now, mock: true }))), (rows) => db.contentBlock.createMany({ data: rows }));

    // ------------------------------------------------------------ medicines (600) with batches
    type Med = { id: string; name: string; mrp: number; gst: number; rx: boolean; salt: string; strength: string };
    const meds: Med[] = [];
    const medRows: Prisma.MedicineCreateManyInput[] = [];
    const brands: [string, string][] = [];
    for (const p of BRAND_PREFIXES) for (const s of BRAND_SUFFIXES) brands.push([p, s]);
    const addMed = (generic: string, brand: string, brandTe: string, strength: string, form: Prisma.MedicineCreateManyInput["form"], rx: boolean, gstBp: number, mrp: number, pack: string, reorder: number) => {
      const mid = id();
      const n = medRows.length + 1;
      medRows.push({ id: mid, sku: `MED-${String(n).padStart(4, "0")}`, slug: `${slugify(`${brand} ${strength}`)}-${n}`, genericName: generic, brandName: brand, brandNameTe: brandTe, strength, form, packSize: pack, rxRequired: rx, scheduleClass: rx ? "H" : "OTC", hsnCode: "30049099", gstRateBp: gstBp, mrpPaise: mrp, reorderLevel: reorder, status: "published", publishedAt: now, mock: true });
      meds.push({ id: mid, name: `${brand} ${strength}`, mrp, gst: gstBp, rx, salt: generic, strength });
    };
    for (const m of proto.medicines) {
      const strength = /(\d+\s?(mg|ml|g|mcg|IU|%))/i.exec(m.n)?.[1] ?? "-";
      addMed(m.n.replace(strength, "").trim() || m.n, m.n.replace(strength, "").trim() || m.n, `${m.n} (తెలుగు పేరు)`, strength, /syrup/i.test(m.pack) ? "syrup" : /sachet/i.test(m.pack) ? "sachet" : /cap/i.test(m.pack) ? "capsule" : "tablet", Boolean(m.rx), 1200, R(m.p), m.pack, 20);
    }
    const saltStrengths = SALTS.flatMap(([salt, strengths, form, rx, gst]) => strengths.map((s) => ({ salt, s, form, rx, gst })));
    for (let i = 0; medRows.length < 600; i++) {
      const ss = saltStrengths[i % saltStrengths.length]!;
      const [bp, bs] = brands[Math.floor(i / saltStrengths.length) % brands.length]!;
      const shift = Math.floor(i / (saltStrengths.length * brands.length));
      const brand = `${bp}${bs}${shift ? ` ${shift + 1}` : ""}`;
      addMed(ss.salt, brand, `${BRAND_TE[bp]}${BRAND_TE[bs]}`, ss.s, ss.form, ss.rx, ss.gst, R(r.pick([18, 25, 32, 45, 60, 85, 110, 150, 220, 340, 480])), ss.form === "tablet" ? "10 tablets" : ss.form === "capsule" ? "10 capsules" : ss.form === "syrup" ? "100 ml" : "1 unit", r.pick([10, 20, 30]));
    }
    await put("Medicine", medRows, (rows) => db.medicine.createMany({ data: rows }));
    // Batches: most healthy; some near expiry (within 60 days) and some below the reorder level, so the reports have content.
    const batches: (Prisma.StockBatchCreateManyInput & { qty: number })[] = [];
    meds.forEach((m, i) => {
      const n = 1 + (i % 3);
      for (let b = 0; b < n; b++) {
        const near = i % 25 === 0 && b === 0;
        const low = i % 17 === 0;
        const expiry = new Date(istMidnightUtc(new Date(now.getTime() + (near ? r.int(10, 50) : r.int(120, 720)) * DAY)).getTime() + 5.5 * 3600_000);
        batches.push({ id: id(), medicineId: m.id, batchNo: `B${String(i + 1).padStart(4, "0")}${String.fromCharCode(65 + b)}`, expiryDate: new Date(`${expiry.toISOString().slice(0, 10)}T00:00:00Z`), qty: low ? r.int(1, 5) : r.int(40, 300), costPaise: Math.round(m.mrp * 0.7), mrpPaise: m.mrp, receivedAt: new Date(now.getTime() - r.int(5, 90) * DAY), mock: true });
      }
    });
    const subs: Prisma.SubstitutionCreateManyInput[] = [];
    const bySalt = new Map<string, Med[]>();
    for (const m of meds) bySalt.set(`${m.salt}|${m.strength}`, [...(bySalt.get(`${m.salt}|${m.strength}`) ?? []), m]);
    for (const group of bySalt.values()) for (let k = 1; k < Math.min(group.length, 4); k++) subs.push({ id: id(), medicineId: group[0]!.id, substituteMedicineId: group[k]!.id, noteEn: "Same salt and strength", noteTe: "అదే మందు, అదే మోతాదు", approvedById: staff.pharmacist, mock: true });
    await put("Substitution", subs, (rows) => db.substitution.createMany({ data: rows }));

    // ------------------------------------------------------------ patients (200), consents, family
    type Pat = { id: string; name: string; mobile: string; locale: "te" | "en" };
    const pats: Pat[] = [];
    const patientRows: Prisma.PatientCreateManyInput[] = [];
    for (let i = 0; i < 200; i++) {
      const [fe, ft] = r.pick(FIRST_NAMES);
      const [se, st] = r.pick(SURNAMES);
      const [town, townTe] = r.pick(TOWNS);
      const nextval = (await db.$queryRaw<{ nextval: bigint }[]>`SELECT nextval('patient_uhid_seq')`)[0]!.nextval;
      const pid = id();
      const mobile = `9${String(100000000 + i * 37).padStart(9, "0")}`;
      const locale = i % 5 === 0 ? "en" : "te";
      patientRows.push({ id: pid, uhid: `NMH-${now.getUTCFullYear()}-${String(nextval).padStart(6, "0")}`, name: `${fe} ${se}`, nameTe: `${ft} ${st}`, ageYears: r.int(1, 85), gender: /Devi|Lakshmi|Padmavathi|Sujatha|Anitha|Madhavi|Kalyani|Swathi|Bhavani|Sravani|Divya|Haritha|Revathi|Usha|Deepika|Keerthi/.test(fe) ? "female" : "male", mobile, villageTown: `${town} (${townTe})`, district: "SPSR Nellore", preferredLocale: locale, mock: true, createdAt: new Date(now.getTime() - r.int(1, 300) * DAY) });
      pats.push({ id: pid, name: `${fe} ${se}`, mobile, locale });
    }
    await put("Patient", patientRows, (rows) => db.patient.createMany({ data: rows }));
    const consents: Prisma.ConsentCreateManyInput[] = [];
    pats.forEach((p, i) => {
      for (const purpose of ["treatment", "communication_whatsapp", ...(i % 3 === 0 ? ["referral_status_sharing" as const] : [])] as const) consents.push({ id: id(), patientId: p.id, purpose, textVersion: `${purpose}.v1`, locale: p.locale, channel: "counter", givenAt: now, active: true, mock: true });
    });
    await put("Consent", consents, (rows) => db.consent.createMany({ data: rows }));
    await put("FamilyLink", Array.from({ length: 20 }, (_, i) => ({ id: id(), ownerPatientId: pats[i * 2]!.id, memberPatientId: pats[i * 2 + 1]!.id, relation: r.pick(["spouse", "child", "parent", "sibling"] as const), mock: true })), (rows) => db.familyLink.createMany({ data: rows }));
    await db.user.update({ where: { id: staff.doctor }, data: { doctorId: docs[0]!.id } });

    // ------------------------------------------------------------ appointments (500), visits, orders, bills
    const appts: Prisma.AppointmentCreateManyInput[] = [];
    const visits: Prisma.VisitCreateManyInput[] = [];
    const notes: Prisma.ConsultationNoteCreateManyInput[] = [];
    const taken = new Set<string>();
    const istDayOf = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);
    const completed: { visitId: string; patientId: string; doctor: Doc; at: Date }[] = [];
    for (let attempt = 0; appts.length < 500 && attempt < 20_000; attempt++) {
      const d = docs[r.int(0, docs.length - 1)]!;
      const dayOffset = r.int(-30, 14);
      const day = new Date(now.getTime() + dayOffset * DAY);
      const ymd = istDayOf(day);
      const weekday = new Date(`${ymd}T00:00:00Z`).getUTCDay();
      if (!d.days.includes(weekday)) continue;
      const slot = d.start + 15 * r.int(0, Math.floor((d.end - d.start) / 15) - 1);
      const slotStart = new Date(new Date(`${ymd}T00:00:00+05:30`).getTime() + slot * 60_000);
      const k = `${d.id}|${slotStart.toISOString()}`;
      if (taken.has(k)) continue;
      taken.add(k);
      const past = slotStart.getTime() < now.getTime() - 3600_000;
      const roll = r.next();
      const status = past ? (roll < 0.7 ? "completed" : roll < 0.85 ? "no_show" : "cancelled") : roll < 0.9 ? "booked" : "cancelled";
      const p = pats[r.int(0, pats.length - 1)]!;
      const aid = id();
      appts.push({ id: aid, referenceCode: code("A", 7), patientId: p.id, departmentId: deptIds.get(d.deptSlug)!, doctorId: d.id, slotStart, slotEnd: new Date(slotStart.getTime() + 15 * 60_000), activeSlot: status === "cancelled" ? null : true, cancelledAt: status === "cancelled" ? new Date(slotStart.getTime() - DAY) : null, cancelReason: status === "cancelled" ? "patient request (sample)" : null, source: r.pick(["web", "whatsapp", "call", "walkin", "reception", "portal", "referral"] as const), status, checkedInAt: status === "completed" ? slotStart : null, createdById: staff.reception, mock: true, createdAt: new Date(slotStart.getTime() - r.int(1, 10) * DAY) });
      if (status === "completed") {
        const vid = id();
        visits.push({ id: vid, patientId: p.id, appointmentId: aid, departmentId: deptIds.get(d.deptSlug)!, doctorId: d.id, type: "opd", status: "completed", startedAt: slotStart, completedAt: new Date(slotStart.getTime() + 12 * 60_000), mock: true });
        completed.push({ visitId: vid, patientId: p.id, doctor: d, at: slotStart });
        if (notes.length < 150) notes.push({ id: id(), visitId: vid, authorUserId: staff.doctor!, bodyEnc: encrypt(env.cipher, `Sample consultation note (MOCK). Complaints reviewed, advised as per plan. Visit ${vid.slice(0, 8)}.`, `ConsultationNote:${vid}`), keyId: env.cipher.keyId, mock: true, createdAt: slotStart });
      }
    }
    await put("Appointment", appts, (rows) => db.appointment.createMany({ data: rows }));
    await put("Visit", visits, (rows) => db.visit.createMany({ data: rows }));
    await put("ConsultationNote", notes, (rows) => db.consultationNote.createMany({ data: rows }));

    const bills: Prisma.BillCreateManyInput[] = [];
    const lines: Prisma.BillLineCreateManyInput[] = [];
    const payments: Prisma.PaymentCreateManyInput[] = [];
    const receipts: Prisma.ReceiptCreateManyInput[] = [];
    const orders: Prisma.OrderCreateManyInput[] = [];
    const labOrders: Prisma.LabOrderCreateManyInput[] = [];
    const labItems: Prisma.LabOrderItemCreateManyInput[] = [];
    const samples: Prisma.SampleCreateManyInput[] = [];
    const results: Prisma.LabResultCreateManyInput[] = [];
    const rxs: Prisma.PrescriptionCreateManyInput[] = [];
    const rxItems: Prisma.PrescriptionItemCreateManyInput[] = [];
    const pOrders: Prisma.PharmacyOrderCreateManyInput[] = [];
    const pItems: Prisma.PharmacyOrderItemCreateManyInput[] = [];
    const moves: Prisma.StockMovementCreateManyInput[] = [];
    const docNo = (p: string, at: Date) => `${p}-${istDayOf(at).replaceAll("-", "")}-${code("", 6)}`;
    const usedCodes = new Set<string>();
    const pay = (billId: string, amount: number, at: Date) => {
      const pid = id();
      payments.push({ id: pid, billId, method: r.pick(["upi", "cash", "card", "upi", "cash"] as const), amountPaise: amount, status: "succeeded", receivedById: staff.billing, counter: "main", mock: true, createdAt: at });
      receipts.push({ id: id(), billId, paymentId: pid, issuedAt: at, mock: true });
    };
    const labStatuses = ["created", "scheduled", "sample_collected", "result_entered", "verified"] as const;
    for (const [i, v] of completed.entries()) {
      const billId = id();
      const bl: Prisma.BillLineCreateManyInput[] = [{ id: id(), billId, type: "consultation", description: `Consultation: ${v.doctor.nameEn}`, refType: "Visit", refId: v.visitId, qty: 1, unitPricePaise: v.doctor.fee, gstPaise: 0, amountPaise: v.doctor.fee }];
      if (i % 2 === 0) {
        const oid = id();
        const loid = id();
        const status = labStatuses[i % labStatuses.length]!;
        orders.push({ id: oid, visitId: v.visitId, patientId: v.patientId, type: "lab", orderedById: staff.doctor!, mock: true, createdAt: v.at });
        labOrders.push({ id: loid, orderNo: docNo("L", v.at), patientId: v.patientId, source: "doctor", clinicalOrderId: oid, status, collectedAt: status === "created" || status === "scheduled" ? null : v.at, resultEnteredAt: status === "result_entered" || status === "verified" ? v.at : null, verifiedAt: status === "verified" ? v.at : null, mock: true, createdAt: v.at });
        for (const t of r.sample(liveTests, r.int(1, 3))) {
          const itemId = id();
          labItems.push({ id: itemId, labOrderId: loid, labTestId: t.id, pricePaise: t.price, status: status === "result_entered" || status === "verified" ? "done" : status === "sample_collected" ? "in_progress" : "pending" });
          bl.push({ id: id(), billId, type: "test", description: `Test: ${t.nameEn}`, refType: "LabOrderItem", refId: itemId, qty: 1, unitPricePaise: t.price, gstPaise: 0, amountPaise: t.price });
          if (status === "result_entered" || status === "verified") {
            results.push({ id: id(), labOrderItemId: itemId, valuesEnc: encrypt(env.cipher, JSON.stringify([{ name: t.nameEn, value: String(r.int(4, 140)), unit: "units", refRange: "sample range", flag: "normal" }]), `LabResult:${itemId}`), keyId: env.cipher.keyId, enteredById: staff.lab!, enteredAt: v.at, verifiedById: status === "verified" ? staff.lab! : null, verifiedAt: status === "verified" ? v.at : null, mock: true });
          }
        }
        if (status !== "created" && status !== "scheduled") samples.push({ id: id(), barcode: `S${code("", 9)}`, labOrderId: loid, sampleType: "Blood", status: "collected", collectedById: staff.lab, collectedAt: v.at });
      }
      if (i % 3 === 0) {
        const rxId = id();
        const oid = id();
        const poId = id();
        const items = r.sample(meds, r.int(1, 3));
        const status = r.pick(["rx_pending", "rx_verified", "ready", "collected", "collected"] as const);
        rxs.push({ id: rxId, visitId: v.visitId, patientId: v.patientId, doctorId: v.doctor.id, mock: true, createdAt: v.at });
        orders.push({ id: oid, visitId: v.visitId, patientId: v.patientId, type: "pharmacy", orderedById: staff.doctor!, mock: true, createdAt: v.at });
        let pickup: string | null = null;
        if (status === "ready" || status === "collected") {
          do pickup = code("", 6);
          while (usedCodes.has(pickup));
          usedCodes.add(pickup);
        }
        pOrders.push({ id: poId, orderNo: docNo("P", v.at), patientId: v.patientId, source: "prescription", clinicalOrderId: oid, prescriptionId: rxId, status, pickupCode: pickup, verifiedById: status === "rx_pending" ? null : staff.pharmacist, verifiedAt: status === "rx_pending" ? null : v.at, readyAt: pickup ? v.at : null, collectedAt: status === "collected" ? v.at : null, mock: true, createdAt: v.at });
        for (const m of items) {
          const qty = r.int(1, 3);
          // MRP includes GST: split it so taxable + GST = MRP.
          const taxable = Math.round((m.mrp * 10_000) / (10_000 + m.gst));
          const gst = m.mrp - taxable;
          const itemId = id();
          rxItems.push({ id: id(), prescriptionId: rxId, medicineId: m.id, dose: "1 tablet", frequency: r.pick(["1-0-1", "1-1-1", "0-0-1"]), durationDays: 5, quantity: qty });
          pItems.push({ id: itemId, orderId: poId, medicineId: m.id, qty, unitPricePaise: taxable, gstPaise: gst });
          if (status === "ready" || status === "collected") bl.push({ id: id(), billId, type: "medicine", description: m.name, refType: "PharmacyOrderItem", refId: itemId, qty, unitPricePaise: taxable, gstPaise: qty * gst, amountPaise: qty * m.mrp });
          if (status === "collected") {
            const batch = batches.filter((b) => b.medicineId === m.id).sort((a, b) => (a.expiryDate as Date).getTime() - (b.expiryDate as Date).getTime()).find((b) => b.qty >= qty);
            if (batch) {
              batch.qty -= qty;
              moves.push({ id: id(), medicineId: m.id, batchId: batch.id, type: "sale", qtyDelta: -qty, refType: "PharmacyOrder", refId: poId, actorUserId: staff.pharmacist, mock: true, createdAt: v.at });
            }
          }
        }
      }
      const total = bl.reduce((a, l) => a + (l.amountPaise as number), 0);
      const paid = i % 10 < 7 ? total : i % 10 < 9 ? Math.round(total / 2) : 0;
      const billStatus = total === 0 ? "paid" : paid >= total ? "paid" : paid > 0 ? "partially_paid" : "open";
      bills.push({ id: billId, billNo: docNo("B", v.at), patientId: v.patientId, visitId: v.visitId, status: billStatus, totalPaise: total, paidPaise: paid, mock: true, createdAt: v.at, closedAt: billStatus === "paid" ? v.at : null });
      lines.push(...bl);
      if (paid > 0) pay(billId, paid, v.at);
    }
    // Stock receipts in the ledger, using the final batch quantities plus what was sold.
    for (const b of batches) {
      const sold = moves.filter((m) => m.batchId === b.id).reduce((a, m) => a - (m.qtyDelta as number), 0);
      moves.push({ id: id(), medicineId: b.medicineId, batchId: b.id, type: "receive", qtyDelta: b.qty + sold, refType: "Receipt", reason: "opening stock (MOCK)", actorUserId: staff.pharmacist, mock: true, createdAt: b.receivedAt as Date });
    }
    await put("StockBatch", batches, (rows) => db.stockBatch.createMany({ data: rows }));
    await put("Bill", bills, (rows) => db.bill.createMany({ data: rows }));
    await put("BillLine", lines, (rows) => db.billLine.createMany({ data: rows }));
    await put("Payment", payments, (rows) => db.payment.createMany({ data: rows }));
    await put("Receipt", receipts, (rows) => db.receipt.createMany({ data: rows }));
    await put("Order", orders, (rows) => db.order.createMany({ data: rows }));
    await put("LabOrder", labOrders, (rows) => db.labOrder.createMany({ data: rows }));
    await put("LabOrderItem", labItems, (rows) => db.labOrderItem.createMany({ data: rows }));
    await put("Sample", samples, (rows) => db.sample.createMany({ data: rows }));
    await put("LabResult", results, (rows) => db.labResult.createMany({ data: rows }));
    await put("Prescription", rxs, (rows) => db.prescription.createMany({ data: rows }));
    await put("PrescriptionItem", rxItems, (rows) => db.prescriptionItem.createMany({ data: rows }));
    await put("PharmacyOrder", pOrders, (rows) => db.pharmacyOrder.createMany({ data: rows }));
    await put("PharmacyOrderItem", pItems, (rows) => db.pharmacyOrderItem.createMany({ data: rows }));
    await put("StockMovement", moves, (rows) => db.stockMovement.createMany({ data: rows }));

    // ------------------------------------------------------------ front desk, blood bank, college
    await put("Vehicle", [["AP39 AB 1081", "ALS"], ["AP39 AB 1082", "BLS"], ["AP39 CD 2108", "BLS"], ["AP39 CD 2109", "ALS"]].map(([reg, type]) => ({ id: id(), regNo: `${reg} (sample)`, type: type as "ALS" | "BLS", mock: true })), (rows) => db.vehicle.createMany({ data: rows }));
    await put("Driver", Array.from({ length: 5 }, (_, i) => ({ id: id(), name: `${FIRST_NAMES[i * 2]![0]} ${SURNAMES[i]![0]} (sample)`, mobile: `90000010${String(i).padStart(2, "0")}`, mock: true })), (rows) => db.driver.createMany({ data: rows }));
    await put("AmbulanceRequest", Array.from({ length: 15 }, (_, i) => {
      const [town] = r.pick(TOWNS);
      const at = new Date(now.getTime() - r.int(1, 30) * DAY);
      return { id: id(), refCode: code("AMB", 6), callerName: `${r.pick(FIRST_NAMES)[0]} (sample)`, callerMobile: pats[i]!.mobile, locationText: `${town} main road (sample)`, landmark: "Near bus stand", condition: r.pick(["chest pain", "accident", "breathing difficulty", "pregnancy"]), status: "completed" as const, dispatchedAt: at, arrivedAt: new Date(at.getTime() + 20 * 60_000), completedAt: new Date(at.getTime() + 90 * 60_000), mock: true, createdAt: at };
    }), (rows) => db.ambulanceRequest.createMany({ data: rows }));
    const referrers = Array.from({ length: 10 }, (_, i) => ({ id: id(), kind: (i % 3 === 0 ? "clinic" : "doctor") as "clinic" | "doctor", name: `Dr. ${r.pick(FIRST_NAMES)[0]} ${r.pick(SURNAMES)[0]} (sample)`, clinicName: i % 3 === 0 ? `${TOWNS[i % TOWNS.length]![0]} Clinic (sample)` : null, town: TOWNS[i % TOWNS.length]![0], mobile: `90000020${String(i).padStart(2, "0")}`, registrationNo: `APMC-SAMPLE-${1000 + i}`, mock: true }));
    await put("Referrer", referrers, (rows) => db.referrer.createMany({ data: rows }));
    await db.user.update({ where: { id: staff.referrer }, data: { referrerId: referrers[0]!.id } });
    await put("Referral", Array.from({ length: 30 }, (_, i) => {
      const p = pats[50 + i]!;
      return { id: id(), refCode: code("R", 7), referrerId: referrers[i % referrers.length]!.id, patientId: p.id, patientName: p.name, patientMobile: p.mobile, departmentId: deptIds.get(deptOrder[i % deptOrder.length]!)!, reason: "Further evaluation (sample)", status: r.pick(["submitted", "accepted", "registered", "seen", "closed"] as const), consentToShareStatus: (50 + i) % 3 === 0, mock: true, createdAt: new Date(now.getTime() - r.int(1, 40) * DAY) };
    }), (rows) => db.referral.createMany({ data: rows }));
    const feedback: Prisma.FeedbackCreateManyInput[] = [];
    const complaints: Prisma.ComplaintCreateManyInput[] = [];
    for (let i = 0; i < 80; i++) {
      const fid = id();
      const rating = r.pick([5, 5, 4, 4, 4, 3, 2, 1]);
      const dep = deptIds.get(deptOrder[i % deptOrder.length]!)!;
      const at = new Date(now.getTime() - r.int(0, 30) * DAY);
      feedback.push({ id: fid, departmentId: dep, rating, comment: rating <= 2 ? "Long wait at the counter (sample)" : "Good care (sample)", channel: "qr", mock: true, createdAt: at });
      if (rating <= 2) complaints.push({ id: id(), refCode: code("C", 7), feedbackId: fid, departmentId: dep, subject: `Low score (${rating}/5)`, details: "Long wait at the counter (sample)", status: r.pick(["open", "in_progress", "resolved"] as const), slaDueAt: new Date(at.getTime() + 48 * 3600_000), mock: true, createdAt: at });
    }
    await put("Feedback", feedback, (rows) => db.feedback.createMany({ data: rows }));
    await put("Complaint", complaints, (rows) => db.complaint.createMany({ data: rows }));
    const groups = ["A_POS", "A_NEG", "B_POS", "B_NEG", "AB_POS", "AB_NEG", "O_POS", "O_NEG"] as const;
    await put("BloodStock", groups.map((g) => ({ id: id(), group: g, units: g.endsWith("NEG") ? r.int(0, 6) : r.int(8, 40), updatedById: staff.admin, mock: true })), (rows) => db.bloodStock.createMany({ data: rows, skipDuplicates: true }));
    await put("DonorRegistration", Array.from({ length: 40 }, (_, i) => ({ id: id(), name: `${r.pick(FIRST_NAMES)[0]} ${r.pick(SURNAMES)[0]}`, mobile: `9${String(300000000 + i * 41).padStart(9, "0")}`, group: groups[i % groups.length]!, ageYears: r.int(18, 55), town: TOWNS[i % TOWNS.length]![0], consentContact: true, mock: true })), (rows) => db.donorRegistration.createMany({ data: rows }));
    await put("BloodRequest", Array.from({ length: 10 }, (_, i) => ({ id: id(), refCode: code("BR", 6), patientName: pats[i + 100]!.name, group: groups[i % groups.length]!, unitsNeeded: r.int(1, 4), ward: `Ward ${r.int(1, 9)}`, contactMobile: pats[i + 100]!.mobile, urgency: r.pick(["routine", "urgent", "emergency"] as const), status: r.pick(["received", "arranging", "fulfilled", "closed"] as const), mock: true })), (rows) => db.bloodRequest.createMany({ data: rows }));
    const courseIds: string[] = [];
    await put("Course", COURSES.map(([level, slug, en, te, de, dt, elig], i) => {
      const cid = id();
      courseIds.push(cid);
      return { id: cid, slug, level, nameEn: en, nameTe: te, durationEn: de, durationTe: dt, eligibilityEn: elig, eligibilityTe: `అర్హత: ${elig} (నమూనా)`, sortOrder: i, status: "published" as const, publishedAt: now, mock: true };
    }), (rows) => db.course.createMany({ data: rows }));
    await put("Intake", COURSES.flatMap((c, i) => [["general", c[7]], ["management", Math.max(1, Math.round(c[7] * 0.15))]].map(([quota, seats]) => ({ id: id(), courseId: courseIds[i]!, academicYear: now.getUTCFullYear(), quota: String(quota), seats: Number(seats), annualFeePaise: R(c[0] === "ug" ? (quota === "general" ? 75000 : 1200000) : c[0] === "pg" ? 300000 : 60000), hostelFeePaise: R(90000), mock: true }))), (rows) => db.intake.createMany({ data: rows }));
    await put("Enquiry", Array.from({ length: 30 }, (_, i) => ({ id: id(), refCode: code("E", 7), courseId: courseIds[i % courseIds.length], name: `${r.pick(FIRST_NAMES)[0]} ${r.pick(SURNAMES)[0]}`, mobile: `9${String(400000000 + i * 43).padStart(9, "0")}`, message: "Please share the fee details (sample)", source: r.pick(["website", "walkin", "phone", "fair"]), status: r.pick(["new", "contacted", "closed"] as const), mock: true, createdAt: new Date(now.getTime() - r.int(0, 30) * DAY) })), (rows) => db.enquiry.createMany({ data: rows }));
    await put("Application", Array.from({ length: 20 }, (_, i) => ({ id: id(), appNo: docNo("APP", now), courseId: courseIds[i % courseIds.length]!, applicantName: `${r.pick(FIRST_NAMES)[0]} ${r.pick(SURNAMES)[0]}`, gender: r.pick(["male", "female"] as const), mobile: `9${String(500000000 + i * 47).padStart(9, "0")}`, examName: i % 2 ? "NEET-UG" : "NEET-PG", examRank: r.int(1000, 200000), status: r.pick(["submitted", "under_review", "shortlisted"] as const), submittedAt: new Date(now.getTime() - r.int(0, 20) * DAY), mock: true })), (rows) => db.application.createMany({ data: rows }));

    return counts;
  } finally {
    await db.$disconnect();
  }
}

/** Expected minimum volumes (BUILD_PROMPT §9). */
export const VOLUMES: Record<string, number> = { Department: 25, Doctor: 60, Service: 120, Package: 40, LabTest: 300, Medicine: 600, Faq: 60 + 25 * 6, Camp: 12, Job: 25, GalleryItem: 30, Patient: 200, Appointment: 500, Testimonial: 3, Scheme: 8, Insurer: 12 };

