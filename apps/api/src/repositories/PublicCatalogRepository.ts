import type { DatabaseConnection } from "../database/connection.ts";
import { BaseRepository } from "./BaseRepository.ts";
import type { PublicDepartment, PublicDoctor, PublicService, PublicServiceCategory } from "../models/PublicCatalog.ts";
import { CONSENT_TEXTS } from "@nmh/contracts";

interface MediaRow {
  altTe: string;
  altEn: string;
  width: number | null;
  height: number | null;
  focalX: number;
  focalY: number;
  bucket: string;
  key: string;
}

export class PublicCatalogRepository extends BaseRepository {
  constructor(db: DatabaseConnection, private readonly mediaBaseUrl?: string, private readonly publicBucket = "nmh-public") {
    super(db);
  }

  private media(row: MediaRow | null): unknown {
    if (!row || !this.mediaBaseUrl) return null;
    const base = this.mediaBaseUrl.replace(/\/$/, "");
    const key = row.key.split("/").map(encodeURIComponent).join("/");
    if (base.startsWith("/")) {
      return {
        url: `${base}/${row.bucket}/${key}`,
        altTe: row.altTe,
        altEn: row.altEn,
        width: row.width,
        height: row.height,
        focalX: row.focalX,
        focalY: row.focalY,
      };
    }
    return {
      url: `${base}/${row.bucket}/${key}`,
      altTe: row.altTe,
      altEn: row.altEn,
      width: row.width,
      height: row.height,
      focalX: row.focalX,
      focalY: row.focalY,
    };
  }

  private departmentFallback(): unknown {
    if (!this.mediaBaseUrl) return null;
    const base = this.mediaBaseUrl.replace(/\/$/, "");
    return {
      url: `${base}/photos/building-front.webp`,
      altTe: "ఆసుపత్రి భవనం",
      altEn: "Hospital building",
      width: 3840,
      height: 2880,
      focalX: 0.5,
      focalY: 0.5,
    };
  }

  private doctorFallback(sortOrder: number): unknown {
    if (!this.mediaBaseUrl) return null;
    const base = this.mediaBaseUrl.replace(/\/$/, "");
    const n = ((Math.max(0, Number.isFinite(sortOrder) ? sortOrder : 0) % 6) + 1);
    return {
      url: `${base}/demo/doctor-${n}.svg`,
      altTe: "చిత్రం అందుబాటులో లేదు",
      altEn: "Doctor placeholder",
      width: 400,
      height: 500,
      focalX: 0.5,
      focalY: 0.5,
    };
  }

  private serviceFallback(slug: string): unknown {
    if (!this.mediaBaseUrl) return null;
    const base = this.mediaBaseUrl.replace(/\/$/, "");
    const key = slug.includes("card") ? "svc-cardiac" :
      slug.includes("diag") || slug.includes("lab") ? "svc-diagnostics" :
      slug.includes("mother") || slug.includes("maternity") ? "svc-mother-child" :
      slug.includes("emergency") ? "svc-emergency" :
      slug.includes("surgery") ? "svc-surgery" : "svc-diagnostics";
    return {
      url: `${base}/demo/${key}.svg`,
      altTe: "సేవ చిత్రం",
      altEn: "Service placeholder",
      width: 640,
      height: 420,
      focalX: 0.5,
      focalY: 0.5,
    };
  }

  private galleryFallback(category: string): unknown {
    if (!this.mediaBaseUrl) return null;
    const base = this.mediaBaseUrl.replace(/\/$/, "");
    const assets: Record<string, { path: string; altTe: string; altEn: string; width: number; height: number }> = {
      hero: { path: "photos/building-front.webp", altTe: "ఆసుపత్రి భవనం", altEn: "Hospital building", width: 3840, height: 2880 },
      emergency: { path: "photos/web/emergency-entrance.webp", altTe: "అత్యవసర ప్రవేశం", altEn: "Emergency entrance", width: 670, height: 394 },
      patient: { path: "photos/web/patient-1.webp", altTe: "రోగి", altEn: "Patient", width: 612, height: 408 },
      equipment: { path: "photos/web/operation-theatre-team.webp", altTe: "ఆపరేషన్ థియేటర్ బృందం", altEn: "Operation theatre team", width: 2400, height: 1600 },
      wards: { path: "photos/web/ward-beds.webp", altTe: "జనరల్ వార్డు", altEn: "General ward", width: 2400, height: 1501 },
      campus: { path: "photos/web/waiting-area.webp", altTe: "వేచి ఉండే ప్రదేశం", altEn: "Waiting area", width: 1601, height: 2400 },
      camps: { path: "photos/dental-camp-mobile-unit.jpg", altTe: "దంత శిబిరం", altEn: "Dental camp", width: 1200, height: 675 },
      "tour-icu": { path: "photos/web/ward-beds.webp", altTe: "ఆసుపత్రి వార్డు", altEn: "Hospital ward", width: 1200, height: 800 },
    };
    const asset = assets[category] ?? assets.campus!;
    return {
      url: `${base}/${asset.path}`,
      altTe: asset.altTe,
      altEn: asset.altEn,
      width: asset.width,
      height: asset.height,
      focalX: 0.5,
      focalY: 0.5,
    };
  }

  async departments(): Promise<{ items: PublicDepartment[] }> {
    const result = await this.db.query<
      Record<string, unknown> & {
        hero: MediaRow | null;
      }
    >(`
      SELECT d.*,
             CASE WHEN ma."id" IS NOT NULL AND fo."bucket" = $1 AND fo."uploadedAt" IS NOT NULL AND fo."deletedAt" IS NULL AND fo."avStatus" <> 'infected'
               THEN jsonb_build_object(
                 'altTe', ma."altTe", 'altEn', ma."altEn",
                 'width', ma."width", 'height', ma."height",
                 'focalX', ma."focalX", 'focalY', ma."focalY",
                 'bucket', fo."bucket", 'key', fo."key"
               )
               ELSE NULL
             END AS hero
      FROM "Department" d
      LEFT JOIN "MediaAsset" ma ON ma."id" = d."heroMediaId"
      LEFT JOIN "FileObject" fo ON fo."id" = ma."fileId"
      WHERE d."status" = 'published'
      ORDER BY d."sortOrder" ASC, d."nameEn" ASC
    `, [this.publicBucket]);

    const items = result.rows.map((row) => {
      const hero = row.hero as MediaRow | null;
      const {
        mock: _mock,
        status: _status,
        createdAt: _createdAt,
        heroMediaId: _heroMediaId,
        hero: _heroRow,
        ...department
      } = row;
      return {
        ...department,
        heroMedia: this.media(hero) ?? this.departmentFallback(),
        updatedAt: department.updatedAt instanceof Date ? department.updatedAt.toISOString() : department.updatedAt,
        publishedAt: department.publishedAt instanceof Date ? department.publishedAt.toISOString() : department.publishedAt,
      } as unknown as PublicDepartment;
    });
    return { items };
  }

  async doctors(department?: string): Promise<{ items: PublicDoctor[] }> {
    const result = await this.db.query<
      Record<string, unknown> & {
        photo: MediaRow | null;
        departments: Array<{ id: string; slug: string; nameTe: string; nameEn: string; primary: boolean }>;
      }
    >(`
      SELECT d.*,
             CASE WHEN ma."id" IS NOT NULL AND fo."bucket" = $2 AND fo."uploadedAt" IS NOT NULL AND fo."deletedAt" IS NULL AND fo."avStatus" <> 'infected'
               THEN jsonb_build_object(
                 'altTe', ma."altTe", 'altEn', ma."altEn",
                 'width', ma."width", 'height', ma."height",
                 'focalX', ma."focalX", 'focalY', ma."focalY",
                 'bucket', fo."bucket", 'key', fo."key"
               )
               ELSE NULL
             END AS photo,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', dep."id",
                 'slug', dep."slug",
                 'nameTe', dep."nameTe",
                 'nameEn', dep."nameEn",
                 'primary', dd."isPrimary" IS TRUE
               ) ORDER BY dep."nameEn")
               FROM "DoctorDepartment" dd
               JOIN "Department" dep ON dep."id" = dd."departmentId"
               WHERE dd."doctorId" = d."id" AND dep."status" = 'published'
             ), '[]'::jsonb) AS departments
      FROM "Doctor" d
      LEFT JOIN "MediaAsset" ma ON ma."id" = d."photoMediaId"
      LEFT JOIN "FileObject" fo ON fo."id" = ma."fileId"
      WHERE d."status" = 'published'
        AND ($1::text IS NULL OR EXISTS (
          SELECT 1
          FROM "DoctorDepartment" dd
          JOIN "Department" dep ON dep."id" = dd."departmentId"
          WHERE dd."doctorId" = d."id"
            AND dep."slug" = $1
            AND dep."status" = 'published'
        ))
      ORDER BY d."sortOrder" ASC, d."nameEn" ASC
    `, [department ?? null, this.publicBucket]);

    const items = result.rows.map((row) => {
      const photo = row.photo as MediaRow | null;
      const {
        mock: _mock,
        status: _status,
        createdAt: _createdAt,
        photoMediaId: _photoMediaId,
        photo: _photoRow,
        departments,
        ...doctor
      } = row;
      return {
        ...doctor,
        photoMedia: this.media(photo) ?? this.doctorFallback(Number(row.sortOrder ?? 0)),
        departments: departments ?? [],
        updatedAt: doctor.updatedAt instanceof Date ? doctor.updatedAt.toISOString() : doctor.updatedAt,
        publishedAt: doctor.publishedAt instanceof Date ? doctor.publishedAt.toISOString() : doctor.publishedAt,
      } as unknown as PublicDoctor;
    });
    return { items };
  }

  async serviceCategories(): Promise<{ items: PublicServiceCategory[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT "id", "slug", "nameTe", "nameEn", "iconKey", "sortOrder"
      FROM "ServiceCategory"
      ORDER BY "sortOrder" ASC, "slug" ASC
    `);
    return {
      items: result.rows.map((row) => ({
        id: row.id,
        slug: row.slug,
        nameTe: row.nameTe,
        nameEn: row.nameEn,
        iconKey: row.iconKey,
        sortOrder: row.sortOrder,
      } as PublicServiceCategory)),
    };
  }

  async services(category?: string, department?: string): Promise<{ items: PublicService[] }> {
    const result = await this.db.query<Record<string, unknown> & { hero: MediaRow | null }>(`
      SELECT s.*,
             CASE WHEN ma."id" IS NOT NULL AND fo."bucket" = $1 AND fo."uploadedAt" IS NOT NULL AND fo."deletedAt" IS NULL AND fo."avStatus" <> 'infected'
               THEN jsonb_build_object(
                 'altTe', ma."altTe", 'altEn', ma."altEn",
                 'width', ma."width", 'height', ma."height",
                 'focalX', ma."focalX", 'focalY', ma."focalY",
                 'bucket', fo."bucket", 'key', fo."key"
               )
               ELSE NULL
             END AS hero
      FROM "Service" s
      LEFT JOIN "ServiceCategory" sc ON sc."id" = s."categoryId"
      LEFT JOIN "Department" dep ON dep."id" = s."departmentId"
      LEFT JOIN "MediaAsset" ma ON ma."id" = s."heroMediaId"
      LEFT JOIN "FileObject" fo ON fo."id" = ma."fileId"
      WHERE s."status" = 'published'
        AND ($2::text IS NULL OR sc."slug" = $2)
        AND ($3::text IS NULL OR (dep."slug" = $3 AND dep."status" = 'published'))
      ORDER BY s."sortOrder" ASC, s."nameEn" ASC
    `, [this.publicBucket, category ?? null, department ?? null]);

    const items = result.rows.map((row) => {
      const hero = row.hero as MediaRow | null;
      const {
        mock: _mock,
        status: _status,
        createdAt: _createdAt,
        heroMediaId: _heroMediaId,
        hero: _heroRow,
        ...service
      } = row;
      return {
        ...service,
        heroMedia: this.media(hero) ?? this.serviceFallback(String(row.slug ?? "")),
        updatedAt: service.updatedAt instanceof Date ? service.updatedAt.toISOString() : service.updatedAt,
        publishedAt: service.publishedAt instanceof Date ? service.publishedAt.toISOString() : service.publishedAt,
      } as unknown as PublicService;
    });
    return { items };
  }

  async department(slug: string): Promise<Record<string, unknown> | null> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT d.*,
             CASE WHEN ma."id" IS NOT NULL AND fo."bucket" = $2 AND fo."uploadedAt" IS NOT NULL AND fo."deletedAt" IS NULL AND fo."avStatus" <> 'infected'
               THEN jsonb_build_object('altTe', ma."altTe", 'altEn', ma."altEn", 'width', ma."width", 'height', ma."height", 'focalX', ma."focalX", 'focalY', ma."focalY", 'bucket', fo."bucket", 'key', fo."key")
               ELSE NULL END AS hero,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object('id', doc."id", 'slug', doc."slug", 'nameTe', doc."nameTe", 'nameEn', doc."nameEn") ORDER BY doc."sortOrder", doc."nameEn")
               FROM "DoctorDepartment" dd
               JOIN "Doctor" doc ON doc."id" = dd."doctorId"
               WHERE dd."departmentId" = d."id" AND doc."status" = 'published'
             ), '[]'::jsonb) AS doctors,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object('id', s."id", 'slug', s."slug", 'nameTe', s."nameTe", 'nameEn', s."nameEn") ORDER BY s."sortOrder", s."nameEn")
               FROM "Service" s
               WHERE s."departmentId" = d."id" AND s."status" = 'published'
             ), '[]'::jsonb) AS services,
             '[]'::jsonb AS faqs
      FROM "Department" d
      LEFT JOIN "MediaAsset" ma ON ma."id" = d."heroMediaId"
      LEFT JOIN "FileObject" fo ON fo."id" = ma."fileId"
      WHERE d."slug" = $1 AND d."status" = 'published'
      LIMIT 1
    `, [slug, this.publicBucket]);
    if (!result.rows[0]) return null;
    const hero = result.rows[0].hero as MediaRow | null;
    const publicRow = this.cleanPublicRow(result.rows[0]);
    const { heroMediaId: _heroMediaId, hero: _hero, ...withoutMediaId } = publicRow;
    return { ...withoutMediaId, heroMedia: this.media(hero) ?? this.departmentFallback() };
  }

  async doctor(slug: string): Promise<Record<string, unknown> | null> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT d.*,
             CASE WHEN ma."id" IS NOT NULL AND fo."bucket" = $2 AND fo."uploadedAt" IS NOT NULL AND fo."deletedAt" IS NULL AND fo."avStatus" <> 'infected'
               THEN jsonb_build_object('altTe', ma."altTe", 'altEn', ma."altEn", 'width', ma."width", 'height', ma."height", 'focalX', ma."focalX", 'focalY', ma."focalY", 'bucket', fo."bucket", 'key', fo."key")
               ELSE NULL END AS photo,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', dep."id", 'slug', dep."slug", 'nameTe', dep."nameTe", 'nameEn', dep."nameEn",
                 'primary', dd."isPrimary" IS TRUE
               ) ORDER BY dep."nameEn")
               FROM "DoctorDepartment" dd
               JOIN "Department" dep ON dep."id" = dd."departmentId"
               WHERE dd."doctorId" = d."id" AND dep."status" = 'published'
             ), '[]'::jsonb) AS departments,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'weekday', ds."weekday", 'startMinute', ds."startMinute", 'endMinute', ds."endMinute",
                 'room', ds."room", 'floorTe', ds."floorTe", 'floorEn', ds."floorEn", 'departmentId', ds."departmentId"
               ) ORDER BY ds."weekday", ds."startMinute")
               FROM "DoctorSchedule" ds
               JOIN "Department" dep ON dep."id" = ds."departmentId"
               WHERE ds."doctorId" = d."id"
                 AND dep."status" = 'published'
                 AND (ds."validFrom" IS NULL OR ds."validFrom" <= CURRENT_DATE)
                 AND (ds."validTo" IS NULL OR ds."validTo" >= CURRENT_DATE)
             ), '[]'::jsonb) AS schedules,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object('id', s."id", 'slug', s."slug", 'nameTe', s."nameTe", 'nameEn', s."nameEn"))
               FROM "ServiceDoctor" sd
               JOIN "Service" s ON s."id" = sd."serviceId"
               WHERE sd."doctorId" = d."id" AND s."status" = 'published'
             ), '[]'::jsonb) AS services,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object('startsAt', dl."startsAt", 'endsAt', dl."endsAt") ORDER BY dl."startsAt")
               FROM "DoctorLeave" dl
               WHERE dl."doctorId" = d."id"
                 AND dl."endsAt" >= CURRENT_TIMESTAMP
                 AND dl."startsAt" <= CURRENT_TIMESTAMP + INTERVAL '30 days'
             ), '[]'::jsonb) AS "upcomingLeave"
      FROM "Doctor" d
      LEFT JOIN "MediaAsset" ma ON ma."id" = d."photoMediaId"
      LEFT JOIN "FileObject" fo ON fo."id" = ma."fileId"
      WHERE d."slug" = $1 AND d."status" = 'published'
      LIMIT 1
    `, [slug, this.publicBucket]);
    if (!result.rows[0]) return null;
    const photo = result.rows[0].photo as MediaRow | null;
    const publicRow = this.cleanPublicRow(result.rows[0]);
    const { photoMediaId: _photoMediaId, photo: _photo, ...withoutMediaId } = publicRow;
    return { ...withoutMediaId, photoMedia: this.media(photo) ?? this.doctorFallback(Number(publicRow.sortOrder ?? 0)) };
  }

  async service(slug: string): Promise<Record<string, unknown> | null> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT s.*,
             CASE WHEN ma."id" IS NOT NULL AND fo."bucket" = $2 AND fo."uploadedAt" IS NOT NULL AND fo."deletedAt" IS NULL AND fo."avStatus" <> 'infected'
               THEN jsonb_build_object('altTe', ma."altTe", 'altEn', ma."altEn", 'width', ma."width", 'height', ma."height", 'focalX', ma."focalX", 'focalY', ma."focalY", 'bucket', fo."bucket", 'key', fo."key")
               ELSE NULL END AS hero,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', doc."id", 'slug', doc."slug", 'nameTe', doc."nameTe", 'nameEn', doc."nameEn",
                 'designationTe', doc."designationTe", 'designationEn', doc."designationEn"
               ))
               FROM "ServiceDoctor" sd
               JOIN "Doctor" doc ON doc."id" = sd."doctorId"
               WHERE sd."serviceId" = s."id" AND doc."status" = 'published'
             ), '[]'::jsonb) AS doctors,
             COALESCE((
               SELECT jsonb_agg(jsonb_build_object(
                 'id', t."id", 'slug', t."slug", 'code', t."code", 'nameTe', t."nameTe", 'nameEn', t."nameEn", 'pricePaise', t."pricePaise"
               ))
               FROM "ServiceLabTest" sl
               JOIN "LabTest" t ON t."id" = sl."labTestId"
               WHERE sl."serviceId" = s."id" AND t."status" = 'published'
             ), '[]'::jsonb) AS "labTests"
      FROM "Service" s
      LEFT JOIN "MediaAsset" ma ON ma."id" = s."heroMediaId"
      LEFT JOIN "FileObject" fo ON fo."id" = ma."fileId"
      WHERE s."slug" = $1 AND s."status" = 'published'
      LIMIT 1
    `, [slug, this.publicBucket]);
    if (!result.rows[0]) return null;
    const hero = result.rows[0].hero as MediaRow | null;
    const publicRow = this.cleanPublicRow(result.rows[0]);
    const { heroMediaId: _heroMediaId, hero: _hero, ...withoutMediaId } = publicRow;
    return { ...withoutMediaId, heroMedia: this.media(hero) ?? this.serviceFallback(String(publicRow.slug ?? "")) };
  }

  async labCategories(): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT "id", "slug", "nameTe", "nameEn", "sortOrder"
      FROM "LabCategory"
      ORDER BY "sortOrder" ASC, "slug" ASC
    `);
    return { items: result.rows };
  }

  async labTests(category?: string): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT t.*
      FROM "LabTest" t
      LEFT JOIN "LabCategory" c ON c."id" = t."categoryId"
      WHERE t."status" = 'published'
        AND ($1::text IS NULL OR c."slug" = $1)
      ORDER BY t."nameEn" ASC
    `, [category ?? null]);
    return { items: result.rows.map((row) => this.cleanPublicRow(row)) };
  }

  async labTest(slug: string): Promise<Record<string, unknown> | null> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT t.*
      FROM "LabTest" t
      WHERE t."slug" = $1 AND t."status" = 'published'
      LIMIT 1
    `, [slug]);
    return result.rows[0] ? this.cleanPublicRow(result.rows[0]) : null;
  }

  async packages(): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT p.*
      FROM "Package" p
      WHERE p."status" = 'published'
      ORDER BY p."featured" DESC, p."sortOrder" ASC, p."nameEn" ASC
    `);
    return { items: result.rows.map((row) => this.cleanPublicRow(row)) };
  }

  async package(slug: string): Promise<Record<string, unknown> | null> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT p.*
      FROM "Package" p
      WHERE p."slug" = $1 AND p."status" = 'published'
      LIMIT 1
    `, [slug]);
    if (!result.rows[0]) return null;
    const items = await this.db.query<Record<string, unknown>>(`
      SELECT pi."id", pi."groupTe", pi."groupEn", pi."labelTe", pi."labelEn", pi."sortOrder",
             CASE WHEN t."id" IS NOT NULL THEN jsonb_build_object(
               'id', t."id", 'slug', t."slug", 'code', t."code",
               'nameTe', t."nameTe", 'nameEn', t."nameEn", 'pricePaise', t."pricePaise"
             ) ELSE NULL END AS "labTest"
      FROM "PackageItem" pi
      LEFT JOIN "LabTest" t ON t."id" = pi."labTestId"
        AND t."status" = 'published'
      WHERE pi."packageId" = $1
      ORDER BY pi."sortOrder" ASC
    `, [result.rows[0].id]);
    return { ...this.cleanPublicRow(result.rows[0]), items: items.rows };
  }

  async gallery(site?: string, category?: string): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown> & { media: MediaRow | null }>(`
      SELECT g.*,
             CASE WHEN ma."id" IS NOT NULL AND fo."bucket" = $3 AND fo."uploadedAt" IS NOT NULL AND fo."deletedAt" IS NULL AND fo."avStatus" <> 'infected'
               THEN jsonb_build_object(
                 'altTe', ma."altTe", 'altEn', ma."altEn",
                 'width', ma."width", 'height', ma."height",
                 'focalX', ma."focalX", 'focalY', ma."focalY",
                 'bucket', fo."bucket", 'key', fo."key"
               )
               ELSE NULL
             END AS media
      FROM "GalleryItem" g
      LEFT JOIN "MediaAsset" ma ON ma."id" = g."mediaId"
      LEFT JOIN "FileObject" fo ON fo."id" = ma."fileId"
      WHERE g."status" = 'published'
        AND ($1::text IS NULL OR g."site" = $1)
        AND ($2::text IS NULL OR g."category" = $2)
      ORDER BY g."sortOrder" ASC, g."createdAt" ASC
    `, [site ?? null, category ?? null, this.publicBucket]);
    const items = result.rows.map((row) => {
      const media = row.media as MediaRow | null;
      const { media: _media, mock: _mock, status: _status, mediaId: _mediaId, ...item } = row;
      return { ...item, media: this.media(media) ?? this.galleryFallback(String(item.category ?? "")) };
    });
    if (items.length === 0 && this.mediaBaseUrl) {
      const base = this.mediaBaseUrl.replace(/\/$/, "");
      const fallback = [
        { id: "asset-building-front", category: "hero", captionEn: "Hospital building", captionTe: "ఆసుపత్రి భవనం", media: { url: `${base}/photos/building-front.webp`, altTe: "ఆసుపత్రి భవనం", altEn: "Hospital building", width: 3840, height: 2880, focalX: 0.5, focalY: 0.5 } },
        { id: "asset-operation-theatre", category: "hero", captionEn: "Operation theatre", captionTe: "శస్త్రచికిత్స గది", media: { url: `${base}/photos/web/operation-theatre-team.webp`, altTe: "శస్త్రచికిత్స గది", altEn: "Operation theatre", width: 1200, height: 800, focalX: 0.5, focalY: 0.5 } },
        { id: "asset-waiting-area", category: "hero", captionEn: "Hospital waiting area", captionTe: "ఆసుపత్రి వేచియుండు స్థలం", media: { url: `${base}/photos/web/waiting-area.webp`, altTe: "ఆసుపత్రి వేచియుండు స్థలం", altEn: "Hospital waiting area", width: 1200, height: 800, focalX: 0.5, focalY: 0.5 } },
        { id: "asset-emergency", category: "emergency", captionEn: "Emergency entrance", captionTe: "అత్యవసర ప్రవేశం", media: { url: `${base}/photos/emergency.jpg`, altTe: "అత్యవసర ప్రవేశం", altEn: "Emergency entrance", width: 1200, height: 800, focalX: 0.5, focalY: 0.5 } },
        { id: "asset-patient-1", category: "patient", captionEn: "Patient waiting area", captionTe: "రోగుల వేచియుండు స్థలం", media: { url: `${base}/photos/web/waiting-area.webp`, altTe: "రోగుల వేచియుండు స్థలం", altEn: "Patient waiting area", width: 1200, height: 800, focalX: 0.5, focalY: 0.5 } },
        { id: "asset-tour-icu", category: "tour-icu", captionEn: "Hospital ward", captionTe: "ఆసుపత్రి వార్డు", media: { url: `${base}/photos/web/ward-beds.webp`, altTe: "ఆసుపత్రి వార్డు", altEn: "Hospital ward", width: 1200, height: 800, focalX: 0.5, focalY: 0.5 } },
      ];
      const filtered = category ? fallback.filter((item) => item.category === category || (category === "hero" && item.category === "hero")) : fallback;
      return { items: filtered.map((item) => ({ id: item.id, site: "hospital", category: item.category, captionTe: item.captionTe, captionEn: item.captionEn, sortOrder: 0, media: item.media })) };
    }
    return { items };
  }

  async schemes(): Promise<{ items: Record<string, unknown>[] }> {
    return this.publishedList("Scheme");
  }

  async insurers(): Promise<{ items: Record<string, unknown>[] }> {
    return this.publishedList("Insurer");
  }

  async faqs(scope?: string, department?: string, groupKey?: string): Promise<{ items: Record<string, unknown>[] }> {
    const values: unknown[] = [];
    const clauses: string[] = [];
    if (scope) {
      values.push(scope);
      clauses.push(`f.scope=$${values.length}`);
    }
    if (department) {
      values.push(department);
      clauses.push(`d.slug=$${values.length}`);
    }
    if (groupKey) {
      values.push(groupKey);
      clauses.push(`f."groupKey"=$${values.length}`);
    }
    const where = clauses.length ? `where f.status='published' and ${clauses.join(" and ")}` : `where f.status='published'`;
    const result = await this.db.query<Record<string, unknown>>(
      `select f.id,f."groupKey",f.scope,f."questionTe",f."questionEn",f."answerTe",f."answerEn",f."sortOrder",f."updatedAt",
              d.id as "departmentId",d.slug as "departmentSlug"
       from "Faq" f
       left join "Department" d on d.id=f."departmentId"
       ${where}
       order by f."sortOrder",f."questionEn"`,
      values,
    );
    return { items: result.rows.map((row) => this.cleanPublicRow(row)) };
  }

  async banners(placement?: string): Promise<{ items: Record<string, unknown>[]; carousel: Record<string, unknown> }> {
    const values: unknown[] = [];
    const placementClause = placement ? `AND b."placement" = $1` : "";
    if (placement) values.push(placement);
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT b.*,
             CASE WHEN ma."id" IS NOT NULL AND fo."uploadedAt" IS NOT NULL AND fo."deletedAt" IS NULL AND fo."avStatus" <> 'infected'
               THEN jsonb_build_object(
                 'altTe', ma."altTe", 'altEn', ma."altEn",
                 'width', ma."width", 'height', ma."height",
                 'focalX', ma."focalX", 'focalY', ma."focalY",
                 'bucket', fo."bucket", 'key', fo."key"
               )
               ELSE NULL
             END AS media
      FROM "Banner" b
      LEFT JOIN "MediaAsset" ma ON ma."id" = b."mediaId"
      LEFT JOIN "FileObject" fo ON fo."id" = ma."fileId"
      WHERE b."status" = 'published'
        AND (b."startsAt" IS NULL OR b."startsAt" <= CURRENT_TIMESTAMP)
        AND (b."endsAt" IS NULL OR b."endsAt" >= CURRENT_TIMESTAMP)
        ${placementClause}
      ORDER BY b."sortOrder" ASC, b."createdAt" ASC
    `, values);

    const items = result.rows.map((row) => {
      const mediaRow = row.media as MediaRow | null;
      let media: unknown = null;
      const localFolders = ["mainbar/", "popup-posters/", "homepage/", "departments/", "doctors/", "services/", "gallery/"];
      if (mediaRow?.key && localFolders.some((folder) => mediaRow.key.startsWith(folder))) {
        media = {
          url: `/nmh_uploads/${mediaRow.key.split("/").map(encodeURIComponent).join("/")}`,
          altTe: mediaRow.altTe,
          altEn: mediaRow.altEn,
          width: mediaRow.width,
          height: mediaRow.height,
          focalX: mediaRow.focalX,
          focalY: mediaRow.focalY,
        };
      } else media = this.media(mediaRow);
      const { media: _media, mock: _mock, status: _status, mediaId: _mediaId, ...item } = row;
      return { ...this.cleanPublicRow(item), media };
    });

    let carousel: Record<string, unknown> = {
      intervalMs: 5000,
      transitionMs: 1400,
      autoplay: true,
      arrows: false,
      indicators: false,
      popupEnabled: true,
    };
    if (placement) {
      const setting = await this.db.query<{ value: unknown }>(
        `SELECT "value" FROM "Setting" WHERE "key" = $1 LIMIT 1`,
        [`banner.carousel.${placement}`],
      );
      if (setting.rows[0]?.value && typeof setting.rows[0].value === "object") {
        carousel = { ...carousel, ...(setting.rows[0].value as Record<string, unknown>) };
      }
    }
    return { items, carousel };
  }

  async camps(): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT * FROM "Camp"
      WHERE "status" = 'published' AND "endsAt" >= CURRENT_TIMESTAMP
      ORDER BY "startsAt" ASC
    `);
    return { items: result.rows.map((row) => this.cleanPublicRow(row)) };
  }

  async camp(slug: string): Promise<Record<string, unknown> | null> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT * FROM "Camp"
      WHERE "slug" = $1 AND "status" = 'published' AND "endsAt" >= CURRENT_TIMESTAMP
      LIMIT 1
    `, [slug]);
    return result.rows[0] ? this.cleanPublicRow(result.rows[0]) : null;
  }

  async jobs(): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT * FROM "Job"
      WHERE "status" = 'published'
        AND ("closesAt" IS NULL OR "closesAt" >= CURRENT_TIMESTAMP)
      ORDER BY "createdAt" DESC
    `);
    return { items: result.rows.map((row) => this.cleanPublicRow(row)) };
  }

  async job(slug: string): Promise<Record<string, unknown> | null> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT * FROM "Job"
      WHERE "slug" = $1 AND "status" = 'published'
        AND ("closesAt" IS NULL OR "closesAt" >= CURRENT_TIMESTAMP)
      LIMIT 1
    `, [slug]);
    return result.rows[0] ? this.cleanPublicRow(result.rows[0]) : null;
  }

  async testimonials(): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT * FROM "Testimonial"
      WHERE "status" = 'published' AND "consentGiven" = true
      ORDER BY "sortOrder" ASC
    `);
    return { items: result.rows.map((row) => this.cleanPublicRow(row)) };
  }

  async accreditations(): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT * FROM "Accreditation"
      WHERE "site" = 'hospital' AND "confirmed" = true
      ORDER BY "sortOrder" ASC
    `);
    return { items: result.rows.map((row) => this.cleanPublicRow(row)) };
  }

  async bloodStock(): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT "group", "units", "updatedAt"
      FROM "BloodStock"
      ORDER BY "group" ASC
    `);
    return { items: result.rows };
  }

  async consentNotices(): Promise<{ items: Record<string, unknown>[] }> {
    const items = Object.entries(CONSENT_TEXTS).flatMap(([purpose, versions]) =>
      Object.entries(versions).map(([textVersion, text]) => ({
        purpose,
        textVersion,
        te: text.te,
        en: text.en,
      })),
    );
    return { items };
  }

  async features(): Promise<{ onlinePharmacy: boolean }> {
    const result = await this.db.query<{ enabled: boolean }>(`
      SELECT "enabled" FROM "FeatureFlag"
      WHERE "key" = 'ENABLE_ONLINE_PHARMACY'
      LIMIT 1
    `);
    return { onlinePharmacy: result.rows[0]?.enabled === true };
  }

  async pages(key: string): Promise<Record<string, unknown> | null> {
    const page = await this.db.query<Record<string, unknown>>(`
      SELECT p.*, COALESCE(
        (SELECT jsonb_agg(to_jsonb(b) ORDER BY b."sortOrder")
         FROM "ContentBlock" b
         WHERE b."pageId" = p."id" AND b."status" = 'published'),
        '[]'::jsonb
      ) AS blocks
      FROM "Page" p
      WHERE p."key" = $1 AND p."status" = 'published'
      LIMIT 1
    `, [key]);
    if (page.rows[0]) return this.cleanPublicRow(page.rows[0]);
    if (key === "hospital.store-tests") {
      return {
        key,
        titleTe: "పరీక్షలను బుక్ చేయండి",
        titleEn: "Book a test",
        updatedAt: new Date(0).toISOString(),
        blocks: [{
          key: "hospital.store-tests.head",
          type: "plain",
          te: "పరీక్షలను బుక్ చేయండి\nల్యాబ్ పరీక్షలు మరియు ఆరోగ్య ప్యాకేజీలను చూడండి.",
          en: "Book a test\nBrowse laboratory tests and health packages.",
          sortOrder: 0,
          updatedAt: new Date(0).toISOString(),
        }],
      };
    }
    if (key === "hospital.patient-guide") {
      return {
        key,
        titleTe: "రోగి మార్గదర్శి",
        titleEn: "Patient guide",
        updatedAt: new Date(0).toISOString(),
        blocks: [
          {
            key: "hospital.patient-guide.steps",
            type: "list",
            te: "మీ సందర్శనలో 5 అడుగులు\nరిజిస్ట్రేషన్\nవైద్యుడిని చూడండి\nప్రయోజన పరీక్షలు\nబిల్ మరియు రసీదు\nఫాలో-అప్",
            en: "Your OPD visit in 5 steps\nRegistration\nConsult the doctor\nComplete recommended tests\nPay and collect receipt\nFollow-up",
            sortOrder: 0,
            updatedAt: new Date(0).toISOString(),
          },
        ],
      };
    }
    const fallbackTitles: Record<string, { te: string; en: string }> = {
      "hospital.about": { te: "ఆసుపత్రి గురించి", en: "About the hospital" },
      "hospital.leadership": { te: "నాయకత్వం", en: "Leadership" },
      "hospital.vision": { te: "దృష్టి మరియు లక్ష్యం", en: "Vision and mission" },
      "hospital.infrastructure": { te: "మౌలిక సదుపాయాలు", en: "Infrastructure" },
      "hospital.contact": { te: "సంప్రదించండి", en: "Contact" },
      "hospital.referrers": { te: "రిఫరింగ్ వైద్యులు", en: "Referring doctors" },
      "hospital.first-visit": { te: "మొదటి సందర్శన", en: "Your first visit" },
      "hospital.admission": { te: "ఆడ్మిషన్ మరియు డిశ్చార్జ్", en: "Admission and discharge" },
      "hospital.visitors": { te: "సందర్శకుల సమాచారం", en: "Visitor information" },
      "hospital.outstation": { te: "బయటి ప్రాంతాల రోగులు", en: "Outstation patients" },
      "hospital.blood-bank": { te: "బ్లడ్ బ్యాంక్", en: "Blood bank" },
      "hospital.pay-bill": { te: "బిల్ చెల్లింపు", en: "Pay a bill" },
      "hospital.track": { te: "బుకింగ్‌ను ట్రాక్ చేయండి", en: "Track your booking" },
      "hospital.lab-reports": { te: "ల్యాబ్ రిపోర్టులు", en: "Lab reports" },
      "hospital.insurance": { te: "భీమా మరియు క్యాష్‌లెస్", en: "Insurance and cashless care" },
      "hospital.arogyasri": { te: "ఆరోగ్యశ్రీ", en: "Arogya Sri" },
      "hospital.estimates": { te: "ప్రక్రియ ఖర్చు అంచనా", en: "Procedure cost estimates" },
      "hospital.consent": { te: "సమ్మతి నోటీసు", en: "Consent notice" },
      "hospital.rights": { te: "రోగుల హక్కులు", en: "Patient rights" },
      "hospital.feedback": { te: "ఫీడ్బ్యాక్", en: "Feedback" },
      "hospital.faqs": { te: "తరచుగా అడిగే ప్రశ్నలు", en: "Frequently asked questions" },
      "hospital.legal": { te: "చట్టపరమైన సమాచారం", en: "Legal information" },
      "hospital.terms": { te: "నిబంధనలు", en: "Terms" },
      "hospital.privacy": { te: "గోప్యతా విధానం", en: "Privacy" },
      "hospital.disclaimer": { te: "డిస్‌క్లైమర్", en: "Disclaimer" },
      "hospital.accessibility": { te: "ప్రాప్యత", en: "Accessibility" },
      "hospital.data-request": { te: "డేటా అభ్యర్థన", en: "Patient data request" },
      "hospital.virtual-tour": { te: "వర్చువల్ టూర్", en: "Virtual tour" },
      "hospital.search": { te: "శోధన", en: "Search" },
      "hospital.store-pharmacy": { te: "ఫార్మసీ", en: "Pharmacy" },
      "hospital.camps": { te: "ఆరోగ్య శిబిరాలు", en: "Health camps" },
      "hospital.schemes": { te: "పథకాలు", en: "Schemes" },
      "hospital.stories": { te: "రోగుల అనుభవాలు", en: "Patient stories" },
      "hospital.maintenance": { te: "నిర్వహణలో ఉంది", en: "Under maintenance" },
      "hospital.offline": { te: "ఆఫ్‌లైన్", en: "Offline" },
    };
    const fallback = fallbackTitles[key];
    if (fallback) {
      return {
        key,
        titleTe: fallback.te,
        titleEn: fallback.en,
        updatedAt: new Date(0).toISOString(),
        blocks: [],
      };
    }
    return null;
  }

  async opdToday(department?: string): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT jsonb_build_object(
               'id', d."id", 'slug', d."slug", 'nameTe', d."nameTe", 'nameEn', d."nameEn",
               'designationTe', d."designationTe", 'designationEn', d."designationEn"
             ) AS doctor,
             jsonb_build_object(
               'id', dep."id", 'slug', dep."slug", 'nameTe', dep."nameTe", 'nameEn', dep."nameEn"
             ) AS department,
             ds."room", ds."floorTe", ds."floorEn", ds."startMinute", ds."endMinute",
             EXISTS (
               SELECT 1 FROM "DoctorLeave" dl
               WHERE dl."doctorId" = d."id"
                 AND dl."startsAt" <= CURRENT_TIMESTAMP
                 AND dl."endsAt" >= CURRENT_TIMESTAMP
             ) AS "onLeave"
      FROM "DoctorSchedule" ds
      JOIN "Doctor" d ON d."id" = ds."doctorId"
      JOIN "Department" dep ON dep."id" = ds."departmentId"
      WHERE d."status" = 'published' AND dep."status" = 'published'
        AND ds."weekday" = EXTRACT(DOW FROM (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata'))::int
        AND (ds."validFrom" IS NULL OR ds."validFrom" <= CURRENT_DATE)
        AND (ds."validTo" IS NULL OR ds."validTo" >= CURRENT_DATE)
        AND ($1::text IS NULL OR dep."slug" = $1)
      ORDER BY ds."startMinute" ASC, d."nameEn" ASC
    `, [department ?? null]);
    return { items: result.rows };
  }

  async medicines(form?: string, q?: string, rx?: string, limit = 24, cursor?: string): Promise<{ items: Record<string, unknown>[]; nextCursor: string | null }> {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const cursorParts = cursor?.split("|") ?? [];
    const cursorName = cursorParts[0] || null;
    const cursorId = cursorParts[1] || null;
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT "id", "slug", "genericName", "brandName", "brandNameTe", "strength", "form",
             "packSize", "rxRequired", "mrpPaise", "descriptionTe", "descriptionEn", "publishedAt", "updatedAt",
             EXISTS (SELECT 1 FROM "StockBatch" sb WHERE sb."medicineId" = "Medicine"."id" AND sb."qty" > 0) AS "inStock"
      FROM "Medicine"
      WHERE "status" = 'published'
        AND ($1::text IS NULL OR "form"::text = $1)
        AND ($2::text IS NULL OR "genericName" ILIKE '%' || $2 || '%' OR "brandName" ILIKE '%' || $2 || '%' OR "brandNameTe" ILIKE '%' || $2 || '%')
        AND ($3::text IS NULL OR ("rxRequired" = TRUE) = ($3 = 'true'))
        AND ($4::text IS NULL OR ("brandName", "id") > ($4::text, $5::text))
      ORDER BY "brandName" ASC, "id" ASC
      LIMIT $6
    `, [form ?? null, q ?? null, rx ?? null, cursorName, cursorId, safeLimit + 1]);
    const rows = result.rows.slice(0, safeLimit).map((row) => this.cleanPublicRow(row));
    const last = result.rows[safeLimit - 1];
    return {
      items: rows,
      nextCursor: result.rows.length > safeLimit && last ? `${String(last.brandName ?? "")}|${String(last.id ?? "")}` : null,
    };
  }

  async medicine(slug: string): Promise<Record<string, unknown> | null> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT "id", "slug", "genericName", "brandName", "brandNameTe", "strength", "form",
             "packSize", "rxRequired", "mrpPaise", "descriptionTe", "descriptionEn", "publishedAt", "updatedAt",
             EXISTS (SELECT 1 FROM "StockBatch" sb WHERE sb."medicineId" = "Medicine"."id" AND sb."qty" > 0) AS "inStock"
      FROM "Medicine"
      WHERE "slug" = $1 AND "status" = 'published'
      LIMIT 1
    `, [slug]);
    if (!result.rows[0]) return null;
    const medicine = this.cleanPublicRow(result.rows[0]);
    const substitutes = await this.db.query<Record<string, unknown>>(`
      SELECT "id", "slug", "genericName", "brandName", "brandNameTe", "strength", "form",
             "packSize", "rxRequired", "mrpPaise",
             EXISTS (SELECT 1 FROM "StockBatch" sb WHERE sb."medicineId" = "Medicine"."id" AND sb."qty" > 0) AS "inStock"
      FROM "Medicine"
      WHERE "status" = 'published'
        AND "genericName" = $1
        AND "strength" = $2
        AND "id" <> $3
      ORDER BY "brandName" ASC
      LIMIT 8
    `, [medicine.genericName, medicine.strength, medicine.id]);
    return {
      ...medicine,
      substitutes: substitutes.rows.map((row) => this.cleanPublicRow(row)),
    };
  }

  async medicineForms(): Promise<{ items: Array<{ form: string; count: number }> }> {
    const result = await this.db.query<{ form: string; count: string }>(`
      SELECT "form", COUNT(*)::text AS "count"
      FROM "Medicine"
      WHERE "status" = 'published'
      GROUP BY "form"
      ORDER BY "form" ASC
    `);
    return {
      items: result.rows.map((row) => ({ form: row.form, count: Number(row.count) })),
    };
  }

  async search(q: string, limit = 40): Promise<{ items: Record<string, unknown>[] }> {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const pattern = `%${q}%`;
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT 'department'::text AS "type", "id", "slug",
             "nameTe" AS "titleTe", "nameEn" AS "titleEn"
      FROM "Department"
      WHERE "status" = 'published' AND (("nameTe" ILIKE $1) OR ("nameEn" ILIKE $1) OR ("slug" ILIKE $1))
      UNION ALL
      SELECT 'doctor'::text, "id", "slug", "nameTe", "nameEn"
      FROM "Doctor"
      WHERE "status" = 'published' AND (("nameTe" ILIKE $1) OR ("nameEn" ILIKE $1) OR ("slug" ILIKE $1))
      UNION ALL
      SELECT 'service'::text, "id", "slug", "nameTe", "nameEn"
      FROM "Service"
      WHERE "status" = 'published' AND (("nameTe" ILIKE $1) OR ("nameEn" ILIKE $1) OR ("slug" ILIKE $1))
      UNION ALL
      SELECT 'labtest'::text, "id", "slug", "nameTe", "nameEn"
      FROM "LabTest"
      WHERE "status" = 'published' AND (("nameTe" ILIKE $1) OR ("nameEn" ILIKE $1) OR ("slug" ILIKE $1))
      UNION ALL
      SELECT 'faq'::text, "id", NULL::text, "questionTe", "questionEn"
      FROM "Faq"
      WHERE "status" = 'published' AND (("questionTe" ILIKE $1) OR ("questionEn" ILIKE $1) OR ("answerTe" ILIKE $1) OR ("answerEn" ILIKE $1))
      LIMIT $2
    `, [pattern, safeLimit]);
    return { items: result.rows };
  }

  private cleanPublicRow(row: Record<string, unknown>): Record<string, unknown> {
    const { mock: _mock, status: _status, createdAt: _createdAt, ...publicRow } = row;
    return publicRow;
  }

  private async publishedList(table: "Scheme" | "Insurer"): Promise<{ items: Record<string, unknown>[] }> {
    const result = await this.db.query<Record<string, unknown>>(`
      SELECT * FROM "${table}"
      WHERE "status" = 'published'
      ORDER BY "sortOrder" ASC, "nameEn" ASC
    `);
    return { items: result.rows.map((row) => this.cleanPublicRow(row)) };
  }
}
