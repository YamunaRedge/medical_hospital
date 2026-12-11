/**
 * Typed domain events. Every state change writes one of these to the outbox in the SAME
 * transaction as the change and its audit row; the worker relays them to a Redis stream and
 * idempotent consumers react (notify, analytics, cache, SSE, ...). Payloads carry ids and
 * non-secret facts only: never passwords, OTPs, tokens or free-text personal data.
 */
import { z } from "zod";
import { Id } from "./primitives.ts";
import { RoleKey } from "./rbac.ts";

export const EVENT_SCHEMAS = {
  "user.created": z.object({ userId: Id, roles: z.array(RoleKey) }),
  "user.roles_changed": z.object({ userId: Id, before: z.array(RoleKey), after: z.array(RoleKey) }),
  "user.status_changed": z.object({ userId: Id, status: z.enum(["active", "disabled"]) }),
  "auth.user.locked": z.object({ userId: Id, lockedUntil: z.string().datetime(), failedCount: z.number().int() }),
  "auth.password.changed": z.object({ userId: Id }),
  "auth.session.reuse_detected": z.object({ userId: Id, sessionId: Id, revokedCount: z.number().int() }),
  "setting.changed": z.object({ key: z.string(), isPublic: z.boolean() }),
  "flag.changed": z.object({ key: z.string(), enabled: z.boolean() }),
  "notification.template.changed": z.object({ key: z.string(), channel: z.string(), version: z.number().int() }),
  "file.uploaded": z.object({ fileId: Id, purpose: z.string(), mime: z.string(), sizeBytes: z.number().int() }),
  "file.rejected": z.object({ fileId: Id, purpose: z.string(), reason: z.string() }),
  "content.published": z.object({ entityType: z.string(), entityId: Id, version: z.number().int(), action: z.enum(["publish", "rollback", "archive"]), tags: z.array(z.string()) }),
  "doctor.leave.created": z.object({ leaveId: Id, doctorId: Id, startsAt: z.string().datetime(), endsAt: z.string().datetime(), affectedAppointments: z.number().int() }),
  "appointment.created": z.object({ appointmentId: Id, patientId: Id, doctorId: Id.nullable(), departmentId: Id, slotStart: z.string().datetime(), source: z.string() }),
  "appointment.rescheduled": z.object({ appointmentId: Id, fromAppointmentId: Id, slotStart: z.string().datetime() }),
  "appointment.cancelled": z.object({ appointmentId: Id, by: z.enum(["patient", "staff"]), waitlistOffered: Id.nullable() }),
  "appointment.checked_in": z.object({ appointmentId: Id, tokenId: Id, tokenNumber: z.number().int() }),
  "queue.token.issued": z.object({ tokenId: Id, departmentId: Id, number: z.number().int() }),
  "queue.token.called": z.object({ tokenId: Id, departmentId: Id, number: z.number().int(), counter: z.string().nullable() }),
  "queue.token.alert": z.object({ tokenId: Id, departmentId: Id, number: z.number().int(), ahead: z.number().int() }),
  "patient.created": z.object({ patientId: Id, viaDuplicateOverride: z.boolean() }),
  "patient.consent.changed": z.object({ patientId: Id, purpose: z.string(), active: z.boolean(), textVersion: z.string() }),
  "visit.started": z.object({ visitId: Id, patientId: Id, departmentId: Id, doctorId: Id.nullable(), billId: Id.nullable() }),
  "visit.completed": z.object({ visitId: Id, patientId: Id, labOrderId: Id.nullable(), pharmacyOrderId: Id.nullable(), billId: Id.nullable() }),
  "order.lab.created": z.object({ labOrderId: Id, patientId: Id, source: z.string(), items: z.number().int() }),
  "order.pharmacy.created": z.object({ pharmacyOrderId: Id, patientId: Id, source: z.string(), items: z.number().int() }),
  "lab.sample.collected": z.object({ labOrderId: Id, sampleId: Id, barcode: z.string() }),
  "lab.report.released": z.object({ labOrderId: Id, patientId: Id, reportId: Id }),
  "pharmacy.order.ready": z.object({ pharmacyOrderId: Id, patientId: Id }),
  "pharmacy.order.collected": z.object({ pharmacyOrderId: Id, patientId: Id, amountPaise: z.number().int() }),
  "stock.low": z.object({ medicineId: Id, onHand: z.number().int(), reorderLevel: z.number().int() }),
  "stock.near_expiry": z.object({ batchId: Id, medicineId: Id, expiryDate: z.string(), qty: z.number().int() }),
  "bill.created": z.object({ billId: Id, patientId: Id, source: z.string() }),
  "payment.succeeded": z.object({ paymentId: Id, billId: Id, patientId: Id, amountPaise: z.number().int(), method: z.string(), receiptNo: z.number().int() }),
  "payment.failed": z.object({ intentId: Id, billId: Id.nullable(), reason: z.string() }),
  "payment.refunded": z.object({ refundId: Id, paymentId: Id, billId: Id, patientId: Id, amountPaise: z.number().int() }),
  "store.order.created": z.object({ storeOrderId: Id, kind: z.string(), patientId: Id, totalPaise: z.number().int(), payMode: z.string() }),
  "ambulance.requested": z.object({ requestId: Id, refCode: z.string() }),
  "ambulance.status_changed": z.object({ requestId: Id, refCode: z.string(), status: z.string() }),
  "referral.created": z.object({ referralId: Id, referrerId: Id, patientId: Id.nullable() }),
  "referral.status_changed": z.object({ referralId: Id, referrerId: Id, status: z.string(), shared: z.boolean() }),
  "feedback.received": z.object({ feedbackId: Id, departmentId: Id.nullable(), rating: z.number().int() }),
  "feedback.low_score": z.object({ feedbackId: Id, complaintId: Id, departmentId: Id.nullable(), rating: z.number().int() }),
  "admissions.enquiry.created": z.object({ enquiryId: Id, courseId: Id.nullable() }),
  "admissions.application.submitted": z.object({ applicationId: Id, courseId: Id }),
  "bloodbank.request.created": z.object({ requestId: Id, group: z.string(), urgency: z.string() }),
  // M6: public site forms
  "camp.registered": z.object({ campId: Id, registrationId: Id }),
  "callback.requested": z.object({ callbackId: Id, refCode: z.string(), kind: z.string() }),
  "job.applied": z.object({ jobId: Id, applicationId: Id }),
  "datarequest.received": z.object({ dataRequestId: Id, patientId: Id.nullable(), type: z.string() }),
} as const;

export type EventType = keyof typeof EVENT_SCHEMAS;
export type EventPayload<T extends EventType> = z.infer<(typeof EVENT_SCHEMAS)[T]>;
export const EVENT_TYPES = Object.keys(EVENT_SCHEMAS) as EventType[];

/** An event as it travels on the stream. */
export interface DomainEvent<T extends EventType = EventType> {
  id: string;
  type: T;
  aggregateType: string;
  aggregateId: string;
  payload: EventPayload<T>;
  createdAt: string;
}

export function parseEventPayload<T extends EventType>(type: T, payload: unknown): EventPayload<T> {
  return EVENT_SCHEMAS[type].parse(payload) as EventPayload<T>;
}

export function isEventType(type: string): type is EventType {
  return Object.prototype.hasOwnProperty.call(EVENT_SCHEMAS, type);
}
