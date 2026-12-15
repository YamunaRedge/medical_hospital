import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { isIP } from "node:net";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "pg";
import { ANALYTES, ANALYTE_TE, DEPARTMENTS, FIRST_NAMES, SAMPLE_TYPES, SURNAMES, TEST_CATEGORIES } from "../../../packages/db/seed/data.ts";
import { POSTER_PLACEMENT, POSTERS } from "../../../packages/db/seed/posters.ts";
import { HERO_SLIDES, PATIENT_PHOTOS, SCENES } from "../../../packages/db/seed/photos.ts";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, "../../..");
const targetName = "render-free-demo";
const expectedDatabase = "nmh_dev_3uqm";
const seedRole = "nmh_catalog_seed";
const rollbackLogin = "nmh_jobs";
const rollbackRole = "nmh_maintenance";
const ownedIdPrefix = "nmh_demo_";

const departmentSlugs = [
  "cardiology",
  "orthopaedics",
  "obstetrics-gynaecology",
  "general-medicine",
] as const;

const packageTemplates = [
  ["ప్రాథమిక ఆరోగ్య పరీక్ష", "Basic Health Screening", "general"],
  ["సమగ్ర ఆరోగ్య పరీక్ష", "Comprehensive Health Checkup", "general"],
  ["ఎగ్జిక్యూటివ్ ఆరోగ్య పరీక్ష", "Executive Health Checkup", "general"],
  ["వృద్ధుల ఆరోగ్య ప్యాకేజీ", "Senior Citizen Health Package", "senior"],
  ["గుండె ఆరోగ్య పరీక్ష", "Cardiac Health Screening", "heart"],
  ["మధుమేహ ఆరోగ్య అంచనా", "Diabetes Health Assessment", "diabetes"],
  ["మహిళల ఆరోగ్య ప్యాకేజీ", "Women's Wellness Package", "women"],
  ["థైరాయిడ్ ఆరోగ్య అంచనా", "Thyroid Health Assessment", "general"],
  ["మూత్రపిండ ఆరోగ్య పరీక్ష", "Kidney Health Screening", "senior"],
  ["కాలేయ ఆరోగ్య అంచనా", "Liver Health Assessment", "general"],
  ["విటమిన్ ప్రొఫైల్", "Vitamin Profile", "general"],
  ["జ్వర పరీక్షల ప్యాకేజీ", "Fever Assessment Panel", "general"],
  ["శస్త్రచికిత్సకు ముందు ఆరోగ్య అంచనా", "Pre-operative Health Assessment", "general"],
  ["ప్రసవపూర్వ సంరక్షణ అంచనా", "Antenatal Care Assessment", "women"],
  ["పిల్లల ఆరోగ్య అంచనా", "Child Health Assessment", "general"],
  ["ఎముకల ఆరోగ్య పరీక్ష", "Bone Health Screening", "senior"],
  ["పురుషుల ఆరోగ్య పరీక్ష", "Men's Wellness Screening", "general"],
  ["నివారణ ఆరోగ్య పరీక్ష", "Preventive Health Checkup", "general"],
  ["జీవనశైలి ఆరోగ్య అంచనా", "Lifestyle Health Assessment", "general"],
  ["ఉద్యోగుల ఆరోగ్య పరీక్ష", "Employee Health Screening", "general"],
] as const;

type Mode = "seed-dry-run" | "seed-commit" | "rollback-dry-run" | "rollback-commit";

export function resolveMode(args: string[]): Mode {
  const allowed = new Set(["--dry-run", "--execute", "--rollback", "--confirm-rollback"]);
  for (const arg of args) {
    if (!allowed.has(arg)) throw new Error(`Unknown option: ${arg}`);
  }
  if (new Set(args).size !== args.length) throw new Error("Duplicate options are not allowed.");

  const rollback = args.includes("--rollback");
  const execute = args.includes("--execute");
  const confirmRollback = args.includes("--confirm-rollback");
  const dryRun = args.includes("--dry-run");
  if (rollback && execute) throw new Error("Use --confirm-rollback, not --execute, with --rollback.");
  if (confirmRollback && !rollback) throw new Error("--confirm-rollback requires --rollback.");
  if (dryRun && (execute || confirmRollback)) throw new Error("--dry-run cannot be combined with a commit option.");
  if (rollback) return confirmRollback ? "rollback-commit" : "rollback-dry-run";
  return execute ? "seed-commit" : "seed-dry-run";
}

function isLocalHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return isIP(host) !== 0
    || host === "localhost"
    || host.endsWith(".localhost")
    || host.endsWith(".local")
    || host.endsWith(".internal")
    || host === "host.docker.internal"
    || host === "0.0.0.0";
}

export function validateSeedTarget(
  env: Record<string, string | undefined>,
  rollback = false,
): string {
  if (env.NMH_CATALOG_TARGET !== targetName) {
    throw new Error(`Set NMH_CATALOG_TARGET=${targetName} explicitly before running this tool.`);
  }
  const variable = rollback ? "NMH_CATALOG_ROLLBACK_DATABASE_URL" : "NMH_CATALOG_SEED_DATABASE_URL";
  const connectionString = env[variable];
  if (!connectionString) throw new Error(`${variable} is required; no other database URL is used as a fallback.`);

  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error(`${variable} must be a valid PostgreSQL connection URL.`);
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error(`${variable} must use PostgreSQL.`);
  }
  if (isLocalHost(url.hostname)) throw new Error("Local database hosts are refused.");
  if (!url.hostname.toLowerCase().endsWith(".render.com")) {
    throw new Error(`${variable} must use the Render PostgreSQL host.`);
  }
  if (decodeURIComponent(url.pathname.replace(/^\//, "")) !== expectedDatabase) {
    throw new Error(`${variable} must address database ${expectedDatabase}.`);
  }
  if (!["require", "verify-ca", "verify-full"].includes((url.searchParams.get("sslmode") ?? "").toLowerCase())) {
    throw new Error(`${variable} must request TLS with sslmode=require or stronger.`);
  }
  if (connectionString === env.DATABASE_URL
    || connectionString === env.MIGRATION_DATABASE_URL
    || connectionString === env.JOBS_DATABASE_URL) {
    throw new Error(`${variable} must be a separately configured credential, not a runtime, migration, or jobs URL.`);
  }
  const username = decodeURIComponent(url.username);
  const expectedLogin = rollback ? rollbackLogin : seedRole;
  if (username !== expectedLogin) {
    throw new Error(`${variable} must authenticate as the dedicated ${expectedLogin} role.`);
  }
  return connectionString;
}

export function assertDatabaseIdentity(
  identity: { database: string; currentUser: string },
  rollback = false,
): void {
  if (identity.database !== expectedDatabase) {
    throw new Error(`Refusing database ${identity.database}; expected ${expectedDatabase}.`);
  }
  const expectedRole = rollback ? rollbackLogin : seedRole;
  if (identity.currentUser !== expectedRole) {
    throw new Error(`Refusing database role ${identity.currentUser}; expected ${expectedRole}.`);
  }
}

function fallbackFilename(folder: "mainbar" | "popup-posters", prefix: string, index: number, count: number): string {
  for (let suffix = 0; suffix < 10_000; suffix += 1) {
    const filename = `${prefix}-${suffix}.webp`;
    const checksum = [...filename].reduce((sum, character) => sum + character.charCodeAt(0), 0);
    if (checksum % count === index) return `${folder}/${filename}`;
  }
  throw new Error(`Could not select a stable static fallback for ${folder}.`);
}

async function assertLatestMigration(client: Client): Promise<void> {
  const migrationDirectory = path.join(repositoryRoot, "packages", "db", "prisma", "migrations");
  const migrations = (await readdir(migrationDirectory))
    .filter((name) => /^\d{14}_.+/.test(name))
    .sort();
  const latest = migrations[migrations.length - 1];
  if (!latest) throw new Error("No Prisma migrations were found in the repository.");
  const result = await client.query(
    `SELECT 1 FROM "_prisma_migrations"
     WHERE migration_name = $1 AND finished_at IS NOT NULL AND rolled_back_at IS NULL
     LIMIT 1`,
    [latest],
  );
  if (result.rowCount !== 1) throw new Error("The target database is not at the latest repository migration.");
}

async function upsertMock(
  client: Client,
  table: string,
  columns: string[],
  values: unknown[],
  conflictColumns = ["id"],
): Promise<void> {
  const placeholders = values.map((_, index) => `$${index + 1}`).join(", ");
  const updates = columns
    .filter((column) => !conflictColumns.includes(column) && column !== "mock")
    .map((column) => `"${column}" = EXCLUDED."${column}"`)
    .join(", ");
  const conflict = conflictColumns.map((column) => `"${column}"`).join(", ");
  const result = await client.query(
    `INSERT INTO "${table}" (${columns.map((column) => `"${column}"`).join(", ")})
     VALUES (${placeholders})
     ON CONFLICT (${conflict}) DO UPDATE SET ${updates}
       WHERE "${table}"."mock" IS TRUE
         AND "${table}"."id" LIKE '${ownedIdPrefix}%'
     RETURNING "id"`,
    values,
  );
  if (result.rowCount !== 1) {
    throw new Error(`Refusing to overwrite a non-demo or non-mock ${table} row.`);
  }
}

async function ensureDepartment(
  client: Client,
  slug: string,
  nameEn: string,
  nameTe: string,
  categoryKey: string,
  index: number,
  now: Date,
): Promise<string> {
  const existing = await client.query<{ id: string; mock: boolean }>(
    `SELECT id, mock FROM "Department" WHERE slug = $1 LIMIT 1`,
    [slug],
  );
  if (existing.rows[0] && !existing.rows[0].mock) {
    throw new Error(`Refusing to attach demo records to non-mock department ${slug}.`);
  }
  if (existing.rows[0] && !existing.rows[0].id.startsWith(ownedIdPrefix)) {
    return existing.rows[0].id;
  }

  const id = existing.rows[0]?.id ?? `nmh_demo_department_${slug}`;
  await upsertMock(client, "Department", [
    "id", "slug", "nameTe", "nameEn", "summaryTe", "summaryEn", "categoryKey",
    "featured", "sortOrder", "status", "publishedAt", "mock", "createdAt", "updatedAt",
  ], [
    id, slug, nameTe, nameEn,
    "నమూనా విభాగం; అన్ని వివరాలు ప్రదర్శన కోసం మాత్రమే.",
    "Sample department; details are for demonstration only.",
    categoryKey, index < 2, index, "published", now, true, now, now,
  ]);
  return id;
}

async function seedCatalog(client: Client): Promise<Record<string, number>> {
  const now = new Date();
  const selectedDepartments = departmentSlugs.map((slug) => {
    const department = DEPARTMENTS.find((item) => item[0] === slug);
    if (!department) throw new Error(`Approved mock department ${slug} is missing from seed data.`);
    return department;
  });
  const departmentIds = new Map<string, string>();
  for (const [index, [slug, nameEn, nameTe, categoryKey]] of selectedDepartments.entries()) {
    departmentIds.set(slug, await ensureDepartment(client, slug, nameEn, nameTe, categoryKey, index, now));
  }

  const serviceCategoryId = "nmh_demo_service_category_consultations";
  await upsertMock(client, "ServiceCategory",
    ["id", "slug", "nameTe", "nameEn", "sortOrder", "mock"],
    [serviceCategoryId, "nmh-demo-consultations", "సంప్రదింపులు", "Consultations", 0, true]);

  const labCategory = TEST_CATEGORIES.find(([slug]) => slug === "biochemistry");
  if (!labCategory) throw new Error("Approved mock biochemistry category is missing from seed data.");
  const labCategoryId = "nmh_demo_lab_category_biochemistry";
  await upsertMock(client, "LabCategory",
    ["id", "slug", "nameTe", "nameEn", "sortOrder", "mock"],
    [labCategoryId, "nmh-demo-biochemistry", labCategory[2], labCategory[1], 0, true]);

  const analyteList = ANALYTES.biochemistry;
  if (!analyteList) throw new Error("Approved mock biochemistry tests are missing from seed data.");
  const analytes = analyteList.slice(0, 8);
  const sampleType = SAMPLE_TYPES.biochemistry;
  if (!sampleType) throw new Error("Approved mock biochemistry sample type is missing from seed data.");
  const labTestIds: string[] = [];
  for (const [index, nameEn] of analytes.entries()) {
    const id = `nmh_demo_lab_test_${String(index + 1).padStart(2, "0")}`;
    const slug = `nmh-demo-${nameEn.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
    await upsertMock(client, "LabTest", [
      "id", "code", "slug", "categoryId", "nameTe", "nameEn", "synonyms",
      "sampleTypeTe", "sampleTypeEn", "preparationTe", "preparationEn", "fastingHours",
      "turnaroundHours", "pricePaise", "status", "publishedAt", "mock", "createdAt", "updatedAt",
    ], [
      id, `NMH-DEMO-T${String(index + 1).padStart(2, "0")}`, slug, labCategoryId,
      `${nameEn} - ${ANALYTE_TE.biochemistry}`, nameEn, ["MOCK"],
      sampleType[1], sampleType[0], null, null, null, 6, 15_000 + ((index + 1) % 50) * 1_000,
      "published", now, true, now, now,
    ]);
    labTestIds.push(id);
  }

  const doctors = [
    { first: FIRST_NAMES[0]!, surname: SURNAMES[0]!, department: "cardiology" },
    { first: FIRST_NAMES[1]!, surname: SURNAMES[1]!, department: "orthopaedics" },
    { first: FIRST_NAMES[2]!, surname: SURNAMES[2]!, department: "obstetrics-gynaecology" },
    { first: FIRST_NAMES[3]!, surname: SURNAMES[3]!, department: "general-medicine" },
  ];
  const doctorIds: string[] = [];
  for (const [index, doctor] of doctors.entries()) {
    const id = `nmh_demo_doctor_${String(index + 1).padStart(2, "0")}`;
    const nameEn = `Dr. ${doctor.first[0]} ${doctor.surname[0]}`;
    const nameTe = `డా. ${doctor.first[1]} ${doctor.surname[1]}`;
    await upsertMock(client, "Doctor", [
      "id", "slug", "nameTe", "nameEn", "designationTe", "designationEn", "gender",
      "qualificationsTe", "qualificationsEn", "experienceYears", "languages", "aboutTe", "aboutEn",
      "consultationFeePaise", "featured", "sortOrder", "status", "publishedAt", "mock", "createdAt", "updatedAt",
    ], [
      id, `nmh-demo-doctor-${String(index + 1).padStart(2, "0")}`, nameTe, nameEn,
      "డెమో ప్రొఫైల్", "Demo profile", "unspecified",
      "నమూనా వివరాలు; నిజమైన వైద్యుడిని సూచించవు.",
      "Sample profile only; not a real clinician.",
      0, ["te", "en"], "ఈ ప్రొఫైల్ ప్రదర్శన కోసం మాత్రమే.",
      "This fictional profile is for demonstration only.",
      0, index === 0, index, "published", now, true, now, now,
    ]);
    doctorIds.push(id);

    const departmentId = departmentIds.get(doctor.department);
    if (!departmentId) throw new Error(`Demo department ${doctor.department} is missing.`);
    await client.query(
      `INSERT INTO "DoctorDepartment" ("doctorId", "departmentId", "isPrimary")
       VALUES ($1, $2, TRUE)
       ON CONFLICT ("doctorId", "departmentId") DO NOTHING`,
      [id, departmentId],
    );
    for (const weekday of [1, 3, 5]) {
      await upsertMock(client, "DoctorSchedule", [
        "id", "doctorId", "departmentId", "weekday", "startMinute", "endMinute", "room",
        "floorTe", "floorEn", "slotMinutes", "maxTokens", "mock", "createdAt", "updatedAt",
      ], [
        `nmh_demo_schedule_${String(index + 1).padStart(2, "0")}_${weekday}`,
        id, departmentId, weekday, 540, 720, "Demo OPD",
        "డెమో ఓపీడీ", "Demo OPD", 10, 20, true, now, now,
      ]);
    }
  }

  const services = selectedDepartments.map(([slug, nameEn, nameTe], index) => ({
    id: `nmh_demo_service_${String(index + 1).padStart(2, "0")}`,
    departmentSlug: slug,
    nameEn: `${nameEn} consultation`,
    nameTe: `${nameTe}: సంప్రదింపు`,
  }));
  for (const [index, service] of services.entries()) {
    await upsertMock(client, "Service", [
      "id", "slug", "categoryId", "departmentId", "nameTe", "nameEn", "summaryTe", "summaryEn",
      "priceMinPaise", "priceMaxPaise", "featured", "sortOrder", "status", "publishedAt",
      "mock", "createdAt", "updatedAt",
    ], [
      service.id, `nmh-demo-service-${String(index + 1).padStart(2, "0")}`, serviceCategoryId,
      departmentIds.get(service.departmentSlug), service.nameTe, service.nameEn,
      "డెమో కేటలాగ్ సమాచారం మాత్రమే; ధరలను ఆసుపత్రి ధృవీకరించాలి.",
      "Demonstration catalogue only; the hospital must confirm availability and charges.",
      50_000, 150_000, index === 0, index, "published", now, true, now, now,
    ]);
    await client.query(
      `INSERT INTO "ServiceDoctor" ("serviceId", "doctorId")
       VALUES ($1, $2)
       ON CONFLICT ("serviceId", "doctorId") DO NOTHING`,
      [service.id, doctorIds[index]],
    );
  }

  const packageIds: string[] = [];
  for (let number = 1; number <= 40; number += 1) {
    const template = packageTemplates[(number - 1) % packageTemplates.length]!;
    const secondVariant = number > packageTemplates.length;
    const [nameTeBase, nameEnBase, purposeKey] = template;
    const id = `nmh_demo_package_${String(number).padStart(2, "0")}`;
    const departmentSlug = purposeKey === "heart"
      ? "cardiology"
      : purposeKey === "women"
        ? "obstetrics-gynaecology"
        : "general-medicine";
    await upsertMock(client, "Package", [
      "id", "slug", "nameTe", "nameEn", "purposeKey", "summaryTe", "summaryEn",
      "pricePaise", "mrpPaise", "featured", "sortOrder", "status", "publishedAt",
      "mock", "createdAt", "updatedAt",
    ], [
      id, `nmh-demo-package-${String(number).padStart(2, "0")}`,
      `${nameTeBase}${secondVariant ? " - డెమో వేరియంట్ 02" : ""}`,
      `${nameEnBase}${secondVariant ? " (Demo variant 02)" : ""}`,
      purposeKey,
      "డెమో ప్యాకేజీ; పరీక్షల జాబితా, ధర మరియు అర్హతలను ఆసుపత్రి ధృవీకరించాలి.",
      "Demonstration package only; the hospital must confirm included tests, price and eligibility.",
      250_000 + ((number - 1) % packageTemplates.length) * 25_000,
      300_000 + ((number - 1) % packageTemplates.length) * 25_000,
      number <= 4, number - 1, "published", now, true, now, now,
    ]);
    packageIds.push(id);

    const departmentId = departmentIds.get(departmentSlug);
    if (!departmentId) throw new Error(`Demo department ${departmentSlug} is missing.`);
    await client.query(
      `INSERT INTO "PackageDepartment" ("packageId", "departmentId")
       VALUES ($1, $2)
       ON CONFLICT ("packageId", "departmentId") DO NOTHING`,
      [id, departmentId],
    );
    for (let item = 1; item <= 8; item += 1) {
      const labTestId = item === 1 ? null : labTestIds[item - 2]!;
      await client.query(
        `INSERT INTO "PackageItem"
          ("id", "packageId", "labTestId", "groupTe", "groupEn", "labelTe", "labelEn", "sortOrder")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT ("id") DO UPDATE SET
           "labTestId" = EXCLUDED."labTestId",
           "groupTe" = EXCLUDED."groupTe",
           "groupEn" = EXCLUDED."groupEn",
           "labelTe" = EXCLUDED."labelTe",
           "labelEn" = EXCLUDED."labelEn",
           "sortOrder" = EXCLUDED."sortOrder"
         WHERE "PackageItem"."packageId" = EXCLUDED."packageId"
           AND "PackageItem"."packageId" LIKE '${ownedIdPrefix}package_%'`,
        [
          `nmh_demo_package_item_${String(number).padStart(2, "0")}_${item}`,
          id, labTestId, item === 1 ? "సేవలు" : labCategory[2],
          item === 1 ? "Services" : labCategory[1],
          item === 1 ? "వైద్య సంప్రదింపు (డెమో అంశం)" : null,
          item === 1 ? "Physician consultation (demo item)" : null,
          item - 1,
        ],
      );
    }
  }

  const photoByFile = new Map(
    [...SCENES, ...HERO_SLIDES, ...PATIENT_PHOTOS].map((photo) => [photo.file, photo]),
  );
  const popupChoices = [
    "assets/photos/web/stethoscope.webp",
    "assets/photos/web/patient-2.webp",
    "assets/photos/web/patient-5.webp",
    "assets/photos/web/x-ray-hand.webp",
    "assets/photos/web/patient-1.webp",
  ];
  for (const [index, poster] of POSTERS.entries()) {
    const photo = photoByFile.get(poster.photo);
    if (!photo) throw new Error(`Approved static poster image is missing from seed metadata: ${poster.key}.`);
    const bytes = await readFile(path.join(repositoryRoot, poster.photo));
    const folderKey = fallbackFilename("popup-posters", `nmh-demo-${poster.key}`, index, popupChoices.length);
    const fileId = `nmh_demo_file_popup_${poster.key}`;
    const mediaId = `nmh_demo_media_popup_${poster.key}`;
    await seedStaticMedia(client, { fileId, mediaId, folderKey, photo, bytes, now });
    const endsAt = poster.days ? new Date(now.getTime() + poster.days * 24 * 60 * 60 * 1000) : null;
    await upsertMock(client, "Banner", [
      "id", "placement", "titleTe", "titleEn", "bodyTe", "bodyEn",
      "ctaLabelTe", "ctaLabelEn", "ctaHref", "mediaId", "startsAt", "endsAt",
      "sortOrder", "status", "publishedAt", "mock", "createdAt", "updatedAt",
    ], [
      `nmh_demo_banner_popup_${poster.key}`, POSTER_PLACEMENT,
      poster.title[1], poster.title[0], poster.body[1], poster.body[0],
      poster.ctaLabel[1], poster.ctaLabel[0], poster.cta, mediaId, now, endsAt,
      index, "published", now, true, now, now,
    ]);
  }

  const mainbarPoster = POSTERS.find((poster) => poster.key === "diabetes");
  if (!mainbarPoster) throw new Error("Approved diabetes poster is missing; mainbar seed cannot be built.");
  const mainbarPhoto = photoByFile.get(mainbarPoster.photo);
  if (!mainbarPhoto) throw new Error("Approved mainbar static image metadata is missing.");
  const mainbarBytes = await readFile(path.join(repositoryRoot, mainbarPoster.photo));
  const mainbarKey = fallbackFilename("mainbar", "nmh-demo-mainbar-diabetes", 1, 6);
  const mainbarMediaId = "nmh_demo_media_mainbar_diabetes";
  await seedStaticMedia(client, {
    fileId: "nmh_demo_file_mainbar_diabetes",
    mediaId: mainbarMediaId,
    folderKey: mainbarKey,
    photo: mainbarPhoto,
    bytes: mainbarBytes,
    now,
  });
  const mainbarEndsAt = mainbarPoster.days
    ? new Date(now.getTime() + mainbarPoster.days * 24 * 60 * 60 * 1000)
    : null;
  await upsertMock(client, "Banner", [
    "id", "placement", "titleTe", "titleEn", "bodyTe", "bodyEn",
    "ctaLabelTe", "ctaLabelEn", "ctaHref", "mediaId", "startsAt", "endsAt",
    "sortOrder", "status", "publishedAt", "mock", "createdAt", "updatedAt",
  ], [
    "nmh_demo_banner_mainbar_diabetes", "mainbar",
    mainbarPoster.title[1], mainbarPoster.title[0], mainbarPoster.body[1], mainbarPoster.body[0],
    mainbarPoster.ctaLabel[1], mainbarPoster.ctaLabel[0], mainbarPoster.cta,
    mainbarMediaId, now, mainbarEndsAt, 0, "published", now, true, now, now,
  ]);

  const galleryPhoto = SCENES.find((photo) => photo.file === "assets/photos/web/waiting-area.webp");
  if (!galleryPhoto) throw new Error("Approved static waiting-area image is missing from seed metadata.");
  const galleryBytes = await readFile(path.join(repositoryRoot, galleryPhoto.file));
  const galleryFilename = "gallery/nmh-demo-campus-0.webp";
  const galleryMediaId = "nmh_demo_media_gallery_campus";
  await seedStaticMedia(client, {
    fileId: "nmh_demo_file_gallery_campus",
    mediaId: galleryMediaId,
    folderKey: galleryFilename,
    photo: galleryPhoto,
    bytes: galleryBytes,
    now,
  });
  await upsertMock(client, "GalleryItem", [
    "id", "mediaId", "site", "category", "captionTe", "captionEn",
    "sortOrder", "status", "publishedAt", "mock", "createdAt",
  ], [
    "nmh_demo_gallery_campus", galleryMediaId, "hospital", "campus",
    galleryPhoto.te, galleryPhoto.en, 0, "published", now, true, now,
  ]);

  const migratedCounts = await verifySeed(client, {
    departmentIds: [...departmentIds.values()],
    doctorIds,
    serviceIds: services.map((service) => service.id),
    labTestIds,
    packageIds,
    bannerIds: [...POSTERS.map((poster) => `nmh_demo_banner_popup_${poster.key}`), "nmh_demo_banner_mainbar_diabetes"],
    mediaIds: [
      ...POSTERS.map((poster) => `nmh_demo_media_popup_${poster.key}`),
      "nmh_demo_media_mainbar_diabetes",
      "nmh_demo_media_gallery_campus",
    ],
    fileIds: [
      ...POSTERS.map((poster) => `nmh_demo_file_popup_${poster.key}`),
      "nmh_demo_file_mainbar_diabetes",
      "nmh_demo_file_gallery_campus",
    ],
  });
  return migratedCounts;
}

async function seedStaticMedia(
  client: Client,
  input: {
    fileId: string;
    mediaId: string;
    folderKey: string;
    photo: { file: string; w: number; h: number; te: string; en: string };
    bytes: Buffer;
    now: Date;
  },
): Promise<void> {
  await upsertMock(client, "FileObject", [
    "id", "bucket", "key", "mime", "originalName", "sizeBytes", "sha256",
    "purpose", "avStatus", "uploadedAt", "mock", "createdAt",
  ], [
    input.fileId, "nmh-public", input.folderKey, "image/webp", path.basename(input.photo.file),
    input.bytes.byteLength, createHash("sha256").update(input.bytes).digest("hex"),
    "media", "clean", input.now, true, input.now,
  ]);
  await upsertMock(client, "MediaAsset", [
    "id", "fileId", "altTe", "altEn", "focalX", "focalY", "width", "height",
    "category", "mock", "createdAt", "updatedAt",
  ], [
    input.mediaId, input.fileId, input.photo.te, input.photo.en,
    0.5, 0.5, input.photo.w, input.photo.h, "demo-catalog", true, input.now, input.now,
  ]);
}

async function verifySeed(
  client: Client,
  ids: {
    departmentIds: string[];
    doctorIds: string[];
    serviceIds: string[];
    labTestIds: string[];
    packageIds: string[];
    bannerIds: string[];
    mediaIds: string[];
    fileIds: string[];
  },
): Promise<Record<string, number>> {
  const countIds = async (table: string, rowIds: string[]) => {
    const result = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "${table}" WHERE id = ANY($1::text[]) AND mock IS TRUE`,
      [rowIds],
    );
    return Number(result.rows[0]?.count ?? 0);
  };
  const packageItems = await client.query<{ count: string }>(
    `SELECT count(*)::text AS count
     FROM "PackageItem" item
     JOIN "Package" package ON package.id = item."packageId"
     WHERE package.id = ANY($1::text[]) AND package.mock IS TRUE`,
    [ids.packageIds],
  );
  const gallery = await countIds("GalleryItem", ["nmh_demo_gallery_campus"]);
  const counts = {
    departments: await countIds("Department", ids.departmentIds),
    doctors: await countIds("Doctor", ids.doctorIds),
    services: await countIds("Service", ids.serviceIds),
    labTests: await countIds("LabTest", ids.labTestIds),
    packages: await countIds("Package", ids.packageIds),
    packageItems: Number(packageItems.rows[0]?.count ?? 0),
    banners: await countIds("Banner", ids.bannerIds),
    mediaAssets: await countIds("MediaAsset", ids.mediaIds),
    fileObjects: await countIds("FileObject", ids.fileIds),
    galleryItems: gallery,
  };
  const expected = {
    departments: 4, doctors: 4, services: 4, labTests: 8,
    packages: 40, packageItems: 320, banners: 6, mediaAssets: 7,
    fileObjects: 7, galleryItems: 1,
  };
  for (const [key, count] of Object.entries(expected)) {
    if (counts[key as keyof typeof counts] !== count) {
      throw new Error(`Seed verification failed for ${key}: expected ${count}, found ${counts[key as keyof typeof counts]}.`);
    }
  }
  return counts;
}

async function rollbackCatalog(client: Client): Promise<Record<string, number>> {
  await client.query(`SET LOCAL ROLE ${rollbackRole}`);
  const identity = await client.query<{ currentUser: string; sessionUser: string }>(
    `SELECT current_user AS "currentUser", session_user AS "sessionUser"`,
  );
  if (identity.rows[0]?.currentUser !== rollbackRole || identity.rows[0]?.sessionUser !== rollbackLogin) {
    throw new Error("Rollback requires nmh_jobs to assume nmh_maintenance.");
  }

  const statements: Array<[string, string]> = [
    ["packageItems", `DELETE FROM "PackageItem" WHERE "packageId" LIKE 'nmh_demo_package_%'`],
    ["packageDepartments", `DELETE FROM "PackageDepartment" WHERE "packageId" LIKE 'nmh_demo_package_%'`],
    ["serviceDoctors", `DELETE FROM "ServiceDoctor" WHERE "serviceId" LIKE 'nmh_demo_service_%'`],
    ["doctorSchedules", `DELETE FROM "DoctorSchedule" WHERE id LIKE 'nmh_demo_schedule_%' AND mock IS TRUE`],
    ["doctorDepartments", `DELETE FROM "DoctorDepartment" WHERE "doctorId" LIKE 'nmh_demo_doctor_%'`],
    ["galleryItems", `DELETE FROM "GalleryItem" WHERE id LIKE 'nmh_demo_gallery_%' AND mock IS TRUE`],
    ["banners", `DELETE FROM "Banner" WHERE id LIKE 'nmh_demo_banner_%' AND mock IS TRUE`],
    ["services", `DELETE FROM "Service" WHERE id LIKE 'nmh_demo_service_%' AND mock IS TRUE`],
    ["packages", `DELETE FROM "Package" WHERE id LIKE 'nmh_demo_package_%' AND mock IS TRUE`],
    ["labTests", `DELETE FROM "LabTest" WHERE id LIKE 'nmh_demo_lab_test_%' AND mock IS TRUE`],
    ["doctors", `DELETE FROM "Doctor" WHERE id LIKE 'nmh_demo_doctor_%' AND mock IS TRUE`],
    ["departments", `DELETE FROM "Department" WHERE id LIKE 'nmh_demo_department_%' AND mock IS TRUE`],
    ["serviceCategories", `DELETE FROM "ServiceCategory" WHERE id = 'nmh_demo_service_category_consultations' AND mock IS TRUE`],
    ["labCategories", `DELETE FROM "LabCategory" WHERE id = 'nmh_demo_lab_category_biochemistry' AND mock IS TRUE`],
    ["mediaAssets", `DELETE FROM "MediaAsset" WHERE id LIKE 'nmh_demo_media_%' AND mock IS TRUE`],
    ["fileObjects", `DELETE FROM "FileObject" WHERE id LIKE 'nmh_demo_file_%' AND mock IS TRUE`],
  ];
  const counts: Record<string, number> = {};
  for (const [key, sql] of statements) {
    const result = await client.query(sql);
    counts[key] = result.rowCount ?? 0;
  }
  return counts;
}

async function databaseIdentity(client: Client): Promise<{ database: string; currentUser: string }> {
  const result = await client.query<{ database: string; currentUser: string }>(
    `SELECT current_database() AS database, current_user AS "currentUser"`,
  );
  return result.rows[0]!;
}

async function validateCatalogSchema(client: Client): Promise<void> {
  const tables = [
    "Department", "Doctor", "DoctorDepartment", "DoctorSchedule", "ServiceCategory", "Service",
    "ServiceDoctor", "LabCategory", "LabTest", "Package", "PackageDepartment", "PackageItem",
    "FileObject", "MediaAsset", "Banner", "GalleryItem",
  ];
  const result = await client.query<{ tableName: string }>(
    `SELECT table_name AS "tableName" FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name = ANY($1::text[])`,
    [tables],
  );
  const found = new Set(result.rows.map((row) => row.tableName));
  const missing = tables.filter((table) => !found.has(table));
  if (missing.length) throw new Error(`Required catalog tables are missing: ${missing.join(", ")}. No migrations are run by this script.`);
}

function printReport(mode: Mode, counts: Record<string, number>): void {
  console.log(JSON.stringify({
    target: targetName,
    mode,
    counts,
    changesCommitted: mode === "seed-commit" || mode === "rollback-commit",
  }, null, 2));
}

async function main(): Promise<void> {
  let client: Client | undefined;
  let transactionOpen = false;
  try {
    const mode = resolveMode(process.argv.slice(2));
    const rollback = mode.startsWith("rollback");
    const connectionString = validateSeedTarget(process.env, rollback);
    client = new Client({ connectionString });
    await client.connect();
    assertDatabaseIdentity(await databaseIdentity(client), rollback);
    if (!rollback) {
      await assertLatestMigration(client);
      await validateCatalogSchema(client);
    }
    await client.query("BEGIN");
    transactionOpen = true;
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("SET LOCAL statement_timeout = '60s'");

    const counts = rollback ? await rollbackCatalog(client) : await seedCatalog(client);
    if (mode === "seed-commit" || mode === "rollback-commit") {
      await client.query("COMMIT");
    } else {
      await client.query("ROLLBACK");
    }
    transactionOpen = false;
    printReport(mode, counts);
    if (mode.endsWith("dry-run")) console.log("Dry run complete; all database changes were rolled back.");
  } catch (error) {
    if (client && transactionOpen) await client.query("ROLLBACK").catch(() => undefined);
    if (error instanceof Error && !("code" in error)) {
      console.error(`Seed operation refused or failed: ${error.message}`);
    } else {
      const code = error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code)
        : "";
      console.error(code ? `Database operation failed (SQLSTATE ${code}). No connection details or values were logged.` : "Database operation failed. No connection details or values were logged.");
    }
    process.exitCode = 1;
  } finally {
    if (client) await client.end().catch(() => undefined);
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (invokedPath === import.meta.url) {
  void main();
}
