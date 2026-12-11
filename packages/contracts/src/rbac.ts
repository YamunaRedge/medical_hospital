/**
 * RBAC catalogue: the single source of truth for roles, permissions and which portal each
 * role may sign in to. The API syncs this into Role / Permission / RolePermission on boot
 * (scripts/bootstrap), checks permissions from the database, and the RBAC matrix test asserts
 * every role x permission pair. Frontends import it only to hide UI they cannot use; the
 * API is always the one that enforces it.
 */
import { z } from "zod";

export const ROLE_KEYS = [
  "patient",
  "reception",
  "doctor",
  "lab",
  "pharmacist",
  "billing",
  "referrer",
  "content_editor",
  "admin",
  "super_admin",
  "viewer",
] as const;
export const RoleKey = z.enum(ROLE_KEYS);
export type RoleKey = z.infer<typeof RoleKey>;

export const ROLE_NAMES: Record<RoleKey, { en: string; te: string }> = {
  patient: { en: "Patient", te: "రోగి" },
  reception: { en: "Reception", te: "రిసెప్షన్" },
  doctor: { en: "Doctor", te: "వైద్యులు" },
  lab: { en: "Laboratory", te: "ల్యాబ్" },
  pharmacist: { en: "Pharmacist", te: "ఫార్మసిస్ట్" },
  billing: { en: "Billing", te: "బిల్లింగ్" },
  referrer: { en: "Referring doctor", te: "రిఫర్ చేసే వైద్యులు" },
  content_editor: { en: "Content editor", te: "కంటెంట్ ఎడిటర్" },
  admin: { en: "Administrator", te: "నిర్వాహకులు" },
  super_admin: { en: "Super administrator", te: "ప్రధాన నిర్వాహకులు" },
  viewer: { en: "Viewer (read only)", te: "వీక్షకులు (చూడటం మాత్రమే)" },
};

/** Every permission, with a staff-facing description (English, admin UI only). */
export const PERMISSIONS = {
  // identity and administration
  "user.read": "List and view staff and patient accounts",
  "user.manage": "Create accounts, disable/enable, unlock, edit names",
  "role.assign": "Grant or remove non-administrative roles",
  "role.assign.privileged": "Grant or remove admin and super_admin roles",
  "audit.read": "Search the audit log",
  "audit.export": "Export the audit log (CSV)",
  "setting.read": "View settings",
  "setting.edit": "Edit non-secret settings",
  "setting.secret.edit": "Edit encrypted settings (payment and WhatsApp keys)",
  "flag.edit": "Turn feature flags on or off",
  "notification.template.read": "View message templates",
  "notification.template.edit": "Edit message templates",
  "notification.log.read": "View sent messages",
  "deadletter.read": "View failed jobs and events",
  "deadletter.manage": "Retry or resolve failed jobs and events",
  "job.read": "View queue and outbox status",
  // files: who may upload which kind, and who may open other people's files of that kind
  "file.upload.prescription": "Upload prescription images",
  "file.upload.lab_report": "Upload lab report files",
  "file.upload.media": "Upload website images",
  "file.upload.resume": "Upload a CV for a job application",
  "file.upload.application_document": "Upload admission documents",
  "file.upload.notice": "Upload college notices",
  "file.read.prescription": "Open any patient's prescription upload",
  "file.read.lab_report": "Open any lab report file",
  "file.read.media": "Open any media upload",
  "file.read.resume": "Open job applicants' CVs",
  "file.read.application_document": "Open admission documents",
  // domain permissions used by later milestones (catalogued now so the matrix is complete)
  "appointment.read": "View appointments",
  "appointment.create": "Book appointments for patients",
  "appointment.checkin": "Check patients in",
  "appointment.cancel": "Cancel or reschedule appointments",
  "queue.manage": "Issue, call, skip and complete queue tokens",
  "patient.read": "Search and view patient records",
  "patient.create": "Register patients",
  "patient.merge": "Merge duplicate patient records",
  "visit.read": "View visits and consultation notes",
  "visit.write": "Write consultation notes",
  "prescription.write": "Write prescriptions",
  "order.create": "Order lab tests and medicines",
  "lab.sample.collect": "Collect and label samples",
  "lab.result.enter": "Enter lab results",
  "labreport.read": "View lab reports",
  "labreport.verify": "Verify lab reports",
  "labreport.release": "Release lab reports to patients",
  "lab.stock.manage": "Manage lab consumables",
  "pharmacy.order.read": "View pharmacy orders",
  "pharmacy.rx.verify": "Verify prescriptions",
  "pharmacy.dispense": "Mark orders ready and collected",
  "pharmacy.stock.manage": "Receive and adjust medicine stock",
  "bill.read": "View bills",
  "bill.create": "Create bills",
  "payment.record": "Record payments",
  "refund.create": "Issue refunds",
  "cashclose.perform": "Close the daily cash register",
  "claim.manage": "Manage scheme claims",
  "price.edit": "Change prices of services, tests, packages and medicines",
  "catalog.edit": "Edit departments, doctors, services, tests and packages",
  "content.edit": "Edit website pages and banners (draft)",
  "content.publish": "Publish and roll back website content",
  "referral.create": "Refer patients",
  "referral.read.own": "Track own referrals",
  "referral.read": "View all referrals",
  "referral.manage": "Update referral status (accept, register, close)",
  "ambulance.manage": "Dispatch ambulances",
  "feedback.read": "Read patient feedback",
  "complaint.manage": "Handle complaints",
  "bloodbank.manage": "Update blood stock",
  "college.admissions.manage": "Manage enquiries and applications",
  "analytics.read": "View dashboards and reports",
  "callback.manage": "Handle callback requests from the website",
  // read-only views for the admin portal (Viewer role)
  "content.read": "View website content and the catalogue in the admin portal",
  "callback.read": "View callback requests",
  "ambulance.read": "View ambulance requests",
} as const;
export type PermissionKey = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as PermissionKey[];
export const PermissionKeySchema = z.enum(PERMISSION_KEYS as [PermissionKey, ...PermissionKey[]]);

const ALL = PERMISSION_KEYS;
const SUPER_ONLY: PermissionKey[] = ["audit.export", "setting.secret.edit", "role.assign.privileged"];

/** Role -> permissions. Patients act on their own data through ownership checks, not permissions. */
export const ROLE_PERMISSIONS: Record<RoleKey, readonly PermissionKey[]> = {
  patient: ["file.upload.prescription"],
  reception: [
    "appointment.read", "appointment.create", "appointment.checkin", "appointment.cancel", "queue.manage",
    "patient.read", "patient.create", "bill.read", "payment.record", "referral.read", "referral.manage", "ambulance.manage", "feedback.read", "file.upload.prescription", "file.read.prescription",
    "callback.manage", "callback.read", "ambulance.read",
  ],
  doctor: [
    "appointment.read", "patient.read", "visit.read", "visit.write", "prescription.write", "order.create",
    "labreport.read", "file.read.prescription", "file.read.lab_report",
  ],
  lab: [
    "patient.read", "lab.sample.collect", "lab.result.enter", "labreport.read", "labreport.verify", "labreport.release",
    "lab.stock.manage", "file.upload.lab_report", "file.read.lab_report",
  ],
  pharmacist: [
    "patient.read", "pharmacy.order.read", "pharmacy.rx.verify", "pharmacy.dispense", "pharmacy.stock.manage", "file.read.prescription",
  ],
  billing: ["patient.read", "bill.read", "bill.create", "payment.record", "refund.create", "cashclose.perform", "claim.manage"],
  referrer: ["referral.create", "referral.read.own"],
  content_editor: ["catalog.edit", "content.edit", "content.publish", "content.read", "file.upload.media", "file.read.media", "file.upload.notice"],
  admin: ALL.filter((p) => !SUPER_ONLY.includes(p)),
  super_admin: ALL,
  // Admin portal, read only: sees every admin page, changes nothing (no edit, manage, create or upload).
  viewer: [
    "analytics.read", "appointment.read", "bill.read", "labreport.read", "feedback.read", "referral.read",
    "callback.read", "ambulance.read", "content.read", "file.read.media", "user.read", "audit.read", "setting.read",
    "notification.template.read", "notification.log.read", "job.read", "deadletter.read",
  ],
};

export const PORTAL_KEYS = [
  "web_hospital",
  "web_college",
  "portal_patient",
  "portal_reception",
  "portal_doctor",
  "portal_lab",
  "portal_pharmacy",
  "portal_billing",
  "portal_referrer",
  "portal_admin",
] as const;
export const Portal = z.enum(PORTAL_KEYS);
export type Portal = z.infer<typeof Portal>;

/** Which roles may hold a session on which portal. */
export const PORTAL_ROLES: Record<Portal, readonly RoleKey[]> = {
  web_hospital: ["patient"],
  web_college: ["patient"],
  portal_patient: ["patient"],
  portal_reception: ["reception"],
  portal_doctor: ["doctor"],
  portal_lab: ["lab"],
  portal_pharmacy: ["pharmacist"],
  portal_billing: ["billing"],
  portal_referrer: ["referrer"],
  // The admin portal also serves Front Desk (reception), Lab Admin (lab) and Viewer; each sees only
  // the sections its permissions allow (owner's admin spec, 2026-11-16).
  portal_admin: ["content_editor", "admin", "super_admin", "reception", "lab", "viewer"],
};

/** Roles that only super_admin may grant or remove. */
export const PRIVILEGED_ROLES: readonly RoleKey[] = ["admin", "super_admin"];

export function permissionsFor(roles: readonly RoleKey[]): Set<PermissionKey> {
  return new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r]));
}

export function canUsePortal(roles: readonly RoleKey[], portal: Portal): boolean {
  return roles.some((r) => PORTAL_ROLES[portal].includes(r));
}
