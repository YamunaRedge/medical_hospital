/**
 * Public read endpoints: published rows only (draft and archived never appear), no `mock` or
 * workflow fields, related rows filtered to published too. Reads go through the tag cache; the
 * tags are the ones CatalogService/PlainService invalidate on every change.
 */
import type { Prisma } from "@nmh/db";
import type { Deps } from "../deps.ts";
import { addDays, istDateOf, istDayStartUtc, istWeekday } from "../domain/slots.ts";
import { ApiError } from "../errors.ts";
import type { PublicCache } from "../lib/cache.ts";

type Data = Record<string, unknown>;
const HIDDEN = new Set(["mock", "status", "createdAt"]);
const PUB = { status: "published" as const };

export function pub(row: Data): Data {
  const out: Data = {};
  for (const [k, v] of Object.entries(row)) {
    if (HIDDEN.has(k)) continue;
    out[k] = v instanceof Date ? v.toISOString() : v;
  }
  return out;
}

const MEDIA_KEYS = ["heroMediaId", "photoMediaId", "logoMediaId", "mediaId"];

export class PublicService {
  constructor(
    private readonly deps: Deps,
    private readonly cache: PublicCache,
  ) {}

  private c<T>(id: string, tags: string[], load: () => Promise<T>) {
    return this.cache.wrap(id, tags, load);
  }

  private publicUrl(bucket: string, key: string): string {
    const base = this.deps.storage.opts.endpoint.replace(/\/$/, "");
    return `${base}/${bucket}/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  /** Replaces *MediaId fields with { url, alt, size, focal point } for published-safe media. */
  async withMedia(rows: Data[]): Promise<Data[]> {
    const ids = [...new Set(rows.flatMap((r) => MEDIA_KEYS.map((k) => r[k]).filter((v): v is string => typeof v === "string")))];
    if (!ids.length) return rows.map(pub);
    const assets = await this.deps.db.mediaAsset.findMany({ where: { id: { in: ids } }, include: { file: true } });
    const byId = new Map(
      assets
        .filter((a) => a.file.uploadedAt && !a.file.deletedAt && a.file.avStatus !== "infected" && a.file.bucket === this.deps.storage.bucketFor("public"))
        .map((a) => [a.id, { url: this.publicUrl(a.file.bucket, a.file.key), altTe: a.altTe, altEn: a.altEn, width: a.width, height: a.height, focalX: a.focalX, focalY: a.focalY }]),
    );
    return rows.map((r) => {
      const out = pub(r);
      for (const k of MEDIA_KEYS) if (k in r) out[k.replace(/Id$/, "")] = typeof r[k] === "string" ? (byId.get(r[k] as string) ?? null) : null;
      return out;
    });
  }

  async departments() {
    return this.c("departments", ["departments"], async () => ({ items: await this.withMedia(await this.deps.db.department.findMany({ where: PUB, orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] })) }));
  }

  async department(slug: string) {
    return this.c(`department:${slug}`, ["departments", "doctors", "services", "faqs"], async () => {
      const dep = await this.deps.db.department.findFirst({ where: { slug, ...PUB } });
      if (!dep) return null;
      const [doctors, services, faqs] = await Promise.all([
        this.deps.db.doctor.findMany({ where: { ...PUB, departments: { some: { departmentId: dep.id } } }, orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] }),
        this.deps.db.service.findMany({ where: { ...PUB, departmentId: dep.id }, orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] }),
        this.deps.db.faq.findMany({ where: { ...PUB, scope: "department", departmentId: dep.id }, orderBy: { sortOrder: "asc" } }),
      ]);
      const [d] = await this.withMedia([dep]);
      return { ...d, doctors: await this.withMedia(doctors), services: await this.withMedia(services), faqs: faqs.map(pub) };
    }).then(notFound("Department"));
  }

  async doctors(q: { department?: string }) {
    return this.c(`doctors:${q.department ?? ""}`, ["doctors", "departments"], async () => {
      const rows = await this.deps.db.doctor.findMany({
        where: { ...PUB, ...(q.department ? { departments: { some: { department: { slug: q.department, ...PUB } } } } : {}) },
        include: { departments: { where: { department: PUB }, include: { department: { select: { id: true, slug: true, nameTe: true, nameEn: true } } } } },
        orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }],
      });
      const media = await this.withMedia(rows);
      return { items: media.map((m, i) => ({ ...m, departments: rows[i]!.departments.map((x) => ({ ...x.department, primary: x.isPrimary === true })) })) };
    });
  }

  async doctor(slug: string) {
    return this.c(`doctor:${slug}`, ["doctors", "departments", "services", "opd"], async () => {
      const doc = await this.deps.db.doctor.findFirst({
        where: { slug, ...PUB },
        include: {
          departments: { where: { department: PUB }, include: { department: { select: { id: true, slug: true, nameTe: true, nameEn: true } } } },
          schedules: { orderBy: [{ weekday: "asc" }, { startMinute: "asc" }] },
          services: { where: { service: PUB }, include: { service: { select: { id: true, slug: true, nameTe: true, nameEn: true } } } },
        },
      });
      if (!doc) return null;
      const now = this.deps.now();
      const leaves = await this.deps.db.doctorLeave.findMany({ where: { doctorId: doc.id, endsAt: { gt: now }, startsAt: { lt: new Date(now.getTime() + 30 * 86_400_000) } }, orderBy: { startsAt: "asc" } });
      const [d] = await this.withMedia([doc]);
      return {
        ...d,
        departments: doc.departments.map((x) => ({ ...x.department, primary: x.isPrimary === true })),
        services: doc.services.map((x) => x.service),
        schedules: doc.schedules.map((s) => ({ weekday: s.weekday, startMinute: s.startMinute, endMinute: s.endMinute, room: s.room, floorTe: s.floorTe, floorEn: s.floorEn, departmentId: s.departmentId })),
        upcomingLeave: leaves.map((l) => ({ startsAt: l.startsAt.toISOString(), endsAt: l.endsAt.toISOString(), reasonTe: l.reasonTe, reasonEn: l.reasonEn })),
      };
    }).then(notFound("Doctor"));
  }

  async serviceCategories() {
    return this.c("service-categories", ["services"], async () => ({ items: (await this.deps.db.serviceCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] })).map(pub) }));
  }

  async services(q: { category?: string; department?: string }) {
    return this.c(`services:${q.category ?? ""}:${q.department ?? ""}`, ["services"], async () => ({
      items: await this.withMedia(
        await this.deps.db.service.findMany({
          where: { ...PUB, ...(q.category ? { category: { slug: q.category } } : {}), ...(q.department ? { department: { slug: q.department, ...PUB } } : {}) },
          orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }],
        }),
      ),
    }));
  }

  async service(slug: string) {
    return this.c(`service:${slug}`, ["services", "doctors", "labtests", "departments"], async () => {
      const s = await this.deps.db.service.findFirst({
        where: { slug, ...PUB },
        include: {
          category: true,
          department: true,
          doctors: { where: { doctor: PUB }, include: { doctor: { select: { id: true, slug: true, nameTe: true, nameEn: true, designationTe: true, designationEn: true } } } },
          relatedTests: { where: { labTest: PUB }, include: { labTest: { select: { id: true, slug: true, code: true, nameTe: true, nameEn: true, pricePaise: true } } } },
        },
      });
      if (!s) return null;
      const [out] = await this.withMedia([s]);
      return {
        ...out,
        category: s.category ? pub(s.category) : null,
        department: s.department?.status === "published" ? { id: s.department.id, slug: s.department.slug, nameTe: s.department.nameTe, nameEn: s.department.nameEn } : null,
        doctors: s.doctors.map((x) => x.doctor),
        labTests: s.relatedTests.map((x) => x.labTest),
      };
    }).then(notFound("Service"));
  }

  async packages() {
    return this.c("packages", ["packages"], async () => ({ items: await this.withMedia(await this.deps.db.package.findMany({ where: PUB, orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] })) }));
  }

  async package(slug: string) {
    return this.c(`package:${slug}`, ["packages", "labtests"], async () => {
      const p = await this.deps.db.package.findFirst({ where: { slug, ...PUB }, include: { items: { orderBy: { sortOrder: "asc" }, include: { labTest: { select: { id: true, slug: true, code: true, nameTe: true, nameEn: true, status: true } } } } } });
      if (!p) return null;
      const [out] = await this.withMedia([p]);
      return {
        ...out,
        items: p.items.map((i) => ({ groupTe: i.groupTe, groupEn: i.groupEn, labelTe: i.labelTe ?? i.labTest?.nameTe ?? null, labelEn: i.labelEn ?? i.labTest?.nameEn ?? null, labTest: i.labTest?.status === "published" ? { id: i.labTest.id, slug: i.labTest.slug, code: i.labTest.code } : null })),
      };
    }).then(notFound("Package"));
  }

  async labCategories() {
    return this.c("lab-categories", ["labtests"], async () => ({ items: (await this.deps.db.labCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { slug: "asc" }] })).map(pub) }));
  }

  async labTests(q: { category?: string }) {
    return this.c(`labtests:${q.category ?? ""}`, ["labtests"], async () => ({
      items: (await this.deps.db.labTest.findMany({ where: { ...PUB, ...(q.category ? { category: { slug: q.category } } : {}) }, orderBy: { nameEn: "asc" } })).map(pub),
    }));
  }

  async labTest(slug: string) {
    return this.c(`labtest:${slug}`, ["labtests"], async () => {
      const t = await this.deps.db.labTest.findFirst({ where: { slug, ...PUB }, include: { category: true } });
      return t ? { ...pub(t), category: pub(t.category) } : null;
    }).then(notFound("Lab test"));
  }

  async schemes() {
    return this.c("schemes", ["schemes"], async () => ({ items: await this.withMedia(await this.deps.db.scheme.findMany({ where: PUB, orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] })) }));
  }

  async insurers() {
    return this.c("insurers", ["insurers"], async () => ({ items: await this.withMedia(await this.deps.db.insurer.findMany({ where: PUB, orderBy: [{ sortOrder: "asc" }, { nameEn: "asc" }] })) }));
  }

  async faqs(q: { scope?: string; department?: string; groupKey?: string }) {
    return this.c(`faqs:${q.scope ?? ""}:${q.department ?? ""}:${q.groupKey ?? ""}`, ["faqs"], async () => ({
      items: (
        await this.deps.db.faq.findMany({
          where: { ...PUB, ...(q.scope ? { scope: q.scope as Prisma.EnumFaqScopeFilter["equals"] } : {}), ...(q.groupKey ? { groupKey: q.groupKey } : {}), ...(q.department ? { department: { slug: q.department } } : {}) },
          orderBy: [{ groupKey: "asc" }, { sortOrder: "asc" }],
        })
      ).map(pub),
    }));
  }

  async banners(q: { placement?: string }) {
    // Time-windowed: cached per minute so a banner's start/end shows within a minute.
    const minute = Math.floor(this.deps.now().getTime() / 60_000);
    return this.c(`banners:${q.placement ?? ""}:${minute}`, ["banners"], async () => {
      const now = this.deps.now();
      return {
        items: await this.withMedia(
          await this.deps.db.banner.findMany({
            where: { ...PUB, ...(q.placement ? { placement: q.placement } : {}), AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] },
            orderBy: { sortOrder: "asc" },
          }),
        ),
      };
    });
  }

  async gallery(q: { site?: string; category?: string }) {
    return this.c(`gallery:${q.site ?? ""}:${q.category ?? ""}`, ["gallery"], async () => ({
      items: await this.withMedia(await this.deps.db.galleryItem.findMany({ where: { ...PUB, ...(q.site ? { site: q.site } : {}), ...(q.category ? { category: q.category } : {}) }, orderBy: { sortOrder: "asc" } })),
    }));
  }

  async camps() {
    const hour = Math.floor(this.deps.now().getTime() / 3_600_000);
    return this.c(`camps:${hour}`, ["camps"], async () => ({ items: await this.withMedia(await this.deps.db.camp.findMany({ where: { ...PUB, endsAt: { gt: this.deps.now() } }, orderBy: { startsAt: "asc" } })) }));
  }

  async jobs() {
    const hour = Math.floor(this.deps.now().getTime() / 3_600_000);
    return this.c(`jobs:${hour}`, ["jobs"], async () => ({ items: (await this.deps.db.job.findMany({ where: { ...PUB, OR: [{ closesAt: null }, { closesAt: { gt: this.deps.now() } }] }, orderBy: { createdAt: "desc" } })).map(pub) }));
  }

  async content(keys: string[]) {
    const sorted = [...new Set(keys)].sort();
    return this.c(`content:${sorted.join(",")}`, ["content"], async () => ({ items: (await this.deps.db.contentBlock.findMany({ where: { ...PUB, key: { in: sorted } }, orderBy: { sortOrder: "asc" } })).map(pub) }));
  }

  /** Doctors with OPD today (Asia/Kolkata), their windows, and whether they are on leave. */
  async opdToday(q: { department?: string }) {
    const today = istDateOf(this.deps.now());
    return this.c(`opd:${today}:${q.department ?? ""}`, ["opd", "doctors", "departments"], async () => {
      const weekday = istWeekday(today);
      const dayStart = istDayStartUtc(today);
      const dayEnd = istDayStartUtc(addDays(today, 1));
      const holiday = await this.deps.db.holiday.findUnique({ where: { date: new Date(`${today}T00:00:00Z`) } });
      const schedules = await this.deps.db.doctorSchedule.findMany({
        where: {
          weekday,
          AND: [{ OR: [{ validFrom: null }, { validFrom: { lte: new Date(`${today}T00:00:00Z`) } }] }, { OR: [{ validTo: null }, { validTo: { gte: new Date(`${today}T00:00:00Z`) } }] }],
          doctor: PUB,
          department: { ...PUB, ...(q.department ? { slug: q.department } : {}) },
        },
        include: { doctor: { select: { id: true, slug: true, nameTe: true, nameEn: true, designationTe: true, designationEn: true } }, department: { select: { id: true, slug: true, nameTe: true, nameEn: true } } },
        orderBy: [{ startMinute: "asc" }],
      });
      const leaves = await this.deps.db.doctorLeave.findMany({ where: { doctorId: { in: schedules.map((s) => s.doctorId) }, startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } } });
      return {
        date: today,
        holiday: holiday ? { nameTe: holiday.nameTe, nameEn: holiday.nameEn, emergencyOnly: holiday.emergencyOnly } : null,
        items: schedules.map((s) => ({
          doctor: s.doctor,
          department: s.department,
          startMinute: s.startMinute,
          endMinute: s.endMinute,
          room: s.room,
          floorTe: s.floorTe,
          floorEn: s.floorEn,
          onLeave: leaves.some((l) => l.doctorId === s.doctorId && l.startsAt < new Date(dayStart.getTime() + s.endMinute * 60_000) && l.endsAt > new Date(dayStart.getTime() + s.startMinute * 60_000)),
        })),
      };
    });
  }
}

function notFound(what: string) {
  return <T>([v, hit]: [T | null, boolean]): [T, boolean] => {
    if (v === null) throw new ApiError("not_found", `${what} not found`);
    return [v, hit];
  };
}
