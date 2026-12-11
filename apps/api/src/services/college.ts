/**
 * College admissions: courses and intakes (admin), public course pages, enquiries and
 * applications (with uploaded documents) into the admissions inbox.
 * Notices, events, faculty and alumni are content for the college-site milestone (M6); their
 * tables exist already.
 */
import type { FastifyRequest } from "fastify";
import type { Prisma } from "@nmh/db";
import { emitEvent, metaOf, snapshot, writeAudit } from "../audit.ts";
import type { AuthContext, Deps } from "../deps.ts";
import { ApiError } from "../errors.ts";
import { afterCursor, decodeCursor, pageResult } from "../lib/cursor.ts";
import { docNo, refCode } from "./ledger.ts";

type CourseRow = Prisma.CourseGetPayload<{ include: { intakes: true } }>;

const courseOut = (c: CourseRow) => ({
  id: c.id,
  slug: c.slug,
  level: c.level,
  nameTe: c.nameTe,
  nameEn: c.nameEn,
  durationTe: c.durationTe,
  durationEn: c.durationEn,
  eligibilityTe: c.eligibilityTe,
  eligibilityEn: c.eligibilityEn,
  status: c.status,
  intakes: c.intakes.map((i) => ({ id: i.id, academicYear: i.academicYear, quota: i.quota, seats: i.seats, annualFeePaise: i.annualFeePaise, hostelFeePaise: i.hostelFeePaise })),
});

const ENQ = ["new", "contacted", "closed"];
const APP_NEXT: Record<string, string[]> = { submitted: ["under_review", "rejected", "withdrawn"], under_review: ["shortlisted", "rejected", "withdrawn"], shortlisted: ["admitted", "rejected", "withdrawn"], admitted: [], rejected: [], withdrawn: [], draft: ["submitted"] };

export class CollegeService {
  constructor(private readonly deps: Deps) {}

  async publicCourses() {
    const rows = await this.deps.db.course.findMany({ where: { status: "published" }, include: { intakes: { orderBy: [{ academicYear: "desc" }, { quota: "asc" }] } }, orderBy: [{ level: "asc" }, { sortOrder: "asc" }] });
    return { items: rows.map(courseOut) };
  }

  async publicCourse(slug: string) {
    const c = await this.deps.db.course.findFirst({ where: { slug, status: "published" }, include: { intakes: true } });
    if (!c) throw new ApiError("not_found", "Course not found");
    return courseOut(c);
  }

  async listCourses() {
    const rows = await this.deps.db.course.findMany({ include: { intakes: true }, orderBy: [{ level: "asc" }, { sortOrder: "asc" }] });
    return { items: rows.map(courseOut) };
  }

  async upsertCourse(req: FastifyRequest, id: string | null, body: { slug: string; level: Prisma.CourseCreateInput["level"]; nameTe: string; nameEn: string; durationTe: string; durationEn: string; eligibilityTe: string; eligibilityEn: string; sortOrder: number; published: boolean }) {
    const { published, ...data } = body;
    const status = published ? "published" : "draft";
    const c = await this.deps.db.$transaction(async (tx) => {
      const row = id
        ? await tx.course.update({ where: { id }, data: { ...data, status, publishedAt: published ? this.deps.now() : null }, include: { intakes: true } })
        : await tx.course.create({ data: { ...data, status, publishedAt: published ? this.deps.now() : null }, include: { intakes: true } });
      await writeAudit(tx, metaOf(req), { action: id ? "college.course.update" : "college.course.create", entity: "Course", entityId: row.id, after: snapshot({ slug: row.slug, status }) });
      if (published) await emitEvent(tx, "content.published", { type: "Course", id: row.id }, { entityType: "Course", entityId: row.id, version: 1, action: "publish", tags: ["courses"] });
      return row;
    });
    return courseOut(c);
  }

  async addIntake(req: FastifyRequest, auth: AuthContext, body: { courseId: string; academicYear: number; quota: string; seats: number; annualFeePaise?: number | null; hostelFeePaise?: number | null }) {
    if ((body.annualFeePaise !== undefined || body.hostelFeePaise !== undefined) && !auth.permissions.has("price.edit")) throw new ApiError("forbidden", "Fees need the price.edit permission");
    const c = await this.deps.db.course.findUnique({ where: { id: body.courseId } });
    if (!c) throw new ApiError("not_found", "Course not found");
    const i = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.intake.upsert({
        where: { courseId_academicYear_quota: { courseId: body.courseId, academicYear: body.academicYear, quota: body.quota } },
        create: { courseId: body.courseId, academicYear: body.academicYear, quota: body.quota, seats: body.seats, annualFeePaise: body.annualFeePaise ?? null, hostelFeePaise: body.hostelFeePaise ?? null },
        // Fees change only when they are sent (and then price.edit was checked above).
        update: { seats: body.seats, ...(body.annualFeePaise !== undefined ? { annualFeePaise: body.annualFeePaise } : {}), ...(body.hostelFeePaise !== undefined ? { hostelFeePaise: body.hostelFeePaise } : {}) },
      });
      await writeAudit(tx, metaOf(req), { action: "college.intake.put", entity: "Intake", entityId: row.id, after: snapshot({ courseId: body.courseId, academicYear: body.academicYear, quota: body.quota, seats: body.seats, annualFeePaise: body.annualFeePaise ?? null }) });
      return row;
    });
    return { id: i.id, courseId: i.courseId, academicYear: i.academicYear, quota: i.quota, seats: i.seats, annualFeePaise: i.annualFeePaise, hostelFeePaise: i.hostelFeePaise };
  }

  async enquire(req: FastifyRequest, body: { courseId?: string | null; name: string; mobile: string; email?: string | null; message?: string | null; source: string }) {
    if (body.courseId && !(await this.deps.db.course.findFirst({ where: { id: body.courseId, status: "published" } }))) throw new ApiError("not_found", "Course not found");
    const e = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.enquiry.create({ data: { refCode: refCode("E", 7), courseId: body.courseId ?? null, name: body.name, mobile: body.mobile, email: body.email ?? null, message: body.message ?? null, source: body.source } });
      await writeAudit(tx, metaOf(req), { action: "admissions.enquiry.create", entity: "Enquiry", entityId: row.id, after: snapshot({ courseId: row.courseId, source: row.source }) });
      await emitEvent(tx, "admissions.enquiry.created", { type: "Enquiry", id: row.id }, { enquiryId: row.id, courseId: row.courseId });
      return row;
    });
    return { id: e.id, refCode: e.refCode, received: true };
  }

  /**
   * An application is submitted in one go. Documents must be application_document uploads made
   * by the same signed-in account (patients' portal or an applicant's account).
   */
  async apply(req: FastifyRequest, auth: AuthContext | null, body: { courseId: string; applicantName: string; dob?: string | null; gender: "male" | "female" | "other" | "unspecified"; mobile: string; email?: string | null; address?: string | null; examName?: string | null; examRank?: number | null; documentFileIds: { fileId: string; docType: string }[] }) {
    if (!(await this.deps.db.course.findFirst({ where: { id: body.courseId, status: "published" } }))) throw new ApiError("not_found", "Course not found");
    if (body.documentFileIds.length) {
      if (!auth) throw new ApiError("unauthenticated", "Sign in to attach documents");
      const files = await this.deps.db.fileObject.findMany({ where: { id: { in: body.documentFileIds.map((d) => d.fileId) }, ownerUserId: auth.userId, purpose: "application_document", deletedAt: null, uploadedAt: { not: null } } });
      if (files.length !== new Set(body.documentFileIds.map((d) => d.fileId)).size) throw new ApiError("not_found", "File not found");
      if (new Set(body.documentFileIds.map((d) => d.docType)).size !== body.documentFileIds.length) throw new ApiError("validation_failed", "One file per document type");
    }
    const a = await this.deps.db.$transaction(async (tx) => {
      const row = await tx.application.create({
        data: {
          appNo: docNo("APP", this.deps.now()),
          courseId: body.courseId,
          applicantName: body.applicantName,
          dob: body.dob ? new Date(`${body.dob}T00:00:00Z`) : null,
          gender: body.gender,
          mobile: body.mobile,
          email: body.email ?? null,
          address: body.address ?? null,
          examName: body.examName ?? null,
          examRank: body.examRank ?? null,
          status: "submitted",
          submittedAt: this.deps.now(),
          documents: { create: body.documentFileIds.map((d) => ({ fileId: d.fileId, docType: d.docType })) },
        },
      });
      await writeAudit(tx, metaOf(req), { action: "admissions.application.submit", entity: "Application", entityId: row.id, after: snapshot({ courseId: row.courseId, documents: body.documentFileIds.length }) });
      await emitEvent(tx, "admissions.application.submitted", { type: "Application", id: row.id }, { applicationId: row.id, courseId: row.courseId });
      return row;
    });
    return { id: a.id, appNo: a.appNo, status: a.status };
  }

  async inbox(q: { cursor?: string; limit: number }) {
    const c = decodeCursor(q.cursor);
    const [enquiries, applications] = await Promise.all([
      this.deps.db.enquiry.findMany({ where: afterCursor(c), orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit + 1, include: { course: { select: { nameEn: true } } } }),
      this.deps.db.application.findMany({ orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: q.limit, include: { course: { select: { nameEn: true } }, documents: { select: { fileId: true, docType: true } } } }),
    ]);
    const page = pageResult(enquiries, q.limit);
    return {
      enquiries: page.rows.map((e) => ({ id: e.id, refCode: e.refCode, course: e.course?.nameEn ?? null, name: e.name, mobile: e.mobile, email: e.email, message: e.message, source: e.source, status: e.status, createdAt: e.createdAt.toISOString() })),
      applications: applications.map((a) => ({ id: a.id, appNo: a.appNo, course: a.course.nameEn, applicantName: a.applicantName, mobile: a.mobile, examName: a.examName, examRank: a.examRank, status: a.status, documents: a.documents, submittedAt: a.submittedAt?.toISOString() ?? null })),
      nextCursor: page.nextCursor,
    };
  }

  async updateEnquiry(req: FastifyRequest, id: string, status: string) {
    if (!ENQ.includes(status)) throw new ApiError("validation_failed", "Enquiry status is new, contacted or closed");
    const e = await this.deps.db.enquiry.findUnique({ where: { id } });
    if (!e) throw new ApiError("not_found", "Enquiry not found");
    await this.deps.db.$transaction(async (tx) => {
      await tx.enquiry.update({ where: { id }, data: { status: status as never } });
      await writeAudit(tx, metaOf(req), { action: "admissions.enquiry.update", entity: "Enquiry", entityId: id, before: snapshot({ status: e.status }), after: snapshot({ status }) });
    });
    return { id, status };
  }

  async updateApplication(req: FastifyRequest, id: string, status: string) {
    const a = await this.deps.db.application.findUnique({ where: { id } });
    if (!a) throw new ApiError("not_found", "Application not found");
    if (!APP_NEXT[a.status]?.includes(status)) throw new ApiError("conflict", `A ${a.status} application cannot become ${status}`);
    await this.deps.db.$transaction(async (tx) => {
      await tx.application.update({ where: { id }, data: { status: status as never } });
      await writeAudit(tx, metaOf(req), { action: "admissions.application.update", entity: "Application", entityId: id, before: snapshot({ status: a.status }), after: snapshot({ status }) });
    });
    return { id, status };
  }
}
