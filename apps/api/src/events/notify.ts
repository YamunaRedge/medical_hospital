/**
 * "notify" consumer: turns events into Message rows (one per event, channel and recipient,
 * enforced by a unique index) and hands them to the BullMQ notifications queue.
 * OTP codes never pass through here (see services/otp-sender.ts).
 * Patients get WhatsApp in their preferred language (opt-out and quiet hours are applied by
 * the notifications worker); ambulance and referral messages go by SMS.
 */
import type { DomainEvent, EventType } from "@nmh/contracts";
import type { Prisma } from "@nmh/db";
import { renderTemplate } from "@nmh/notify";
import type { JobsApi } from "../jobs/queues.ts";
import type { ConsumerSpec, Handler } from "./consumer.ts";

type Tx = Prisma.TransactionClient;
type Locale = "te" | "en";

const istTime = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(locale === "te" ? "te-IN" : "en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));
const istDate = (iso: string, locale: Locale) => new Intl.DateTimeFormat(locale === "te" ? "te-IN" : "en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium" }).format(new Date(iso));
const money = (paise: number) => `₹${(paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const STATUS_TE: Record<string, string> = {
  dispatched: "బయలుదేరింది",
  arrived: "చేరుకుంది",
  completed: "పూర్తయింది",
  cancelled: "రద్దయింది",
  accepted: "అంగీకరించబడింది",
  registered: "నమోదైంది",
  seen: "వైద్యులు చూశారు",
  closed: "ముగిసింది",
  rejected: "తిరస్కరించబడింది",
};
const statusText = (s: string, l: Locale) => (l === "te" ? (STATUS_TE[s] ?? s) : s.replace(/_/g, " "));

async function queueEmailToUser(tx: Tx, event: DomainEvent, userId: string, templateKey: string, vars: (u: { displayName: string; email: string | null; username: string | null; locale: Locale }) => Record<string, string>) {
  const u = await tx.user.findUnique({ where: { id: userId }, select: { displayName: true, email: true, username: true, preferredLocale: true } });
  if (!u?.email) return; // no address: nothing to send
  const tpl = await tx.notificationTemplate.findFirst({ where: { key: templateKey, channel: "email", active: true } });
  if (!tpl) throw new Error(`template ${templateKey}/email is missing`);
  const locale = u.preferredLocale;
  const body = renderTemplate(locale === "te" ? tpl.te : tpl.en, vars({ displayName: u.displayName, email: u.email, username: u.username, locale }));
  await tx.message.createMany({ data: [{ channel: "email", templateKey, toAddress: u.email, locale, body, status: "queued", sourceEventId: event.id }], skipDuplicates: true });
}

/** Renders an active template and stores one Message (unique per event, channel and address). */
async function queueMessage(tx: Tx, event: DomainEvent, m: { channel: "whatsapp" | "sms" | "email"; key: string; to: string; locale: Locale; patientId?: string | null; vars: Record<string, string | number> }) {
  const tpl = await tx.notificationTemplate.findFirst({ where: { key: m.key, channel: m.channel, active: true } });
  if (!tpl) throw new Error(`template ${m.key}/${m.channel} is missing`);
  const body = renderTemplate(m.locale === "te" ? tpl.te : tpl.en, m.vars);
  await tx.message.createMany({ data: [{ channel: m.channel, templateKey: m.key, toAddress: m.to, locale: m.locale, body, status: "queued", sourceEventId: event.id, patientId: m.patientId ?? null }], skipDuplicates: true });
}

async function patientContact(tx: Tx, patientId: string) {
  const p = await tx.patient.findUnique({ where: { id: patientId }, select: { id: true, name: true, mobile: true, preferredLocale: true, erasedAt: true } });
  return p && !p.erasedAt && p.mobile ? { id: p.id, name: p.name, mobile: p.mobile, locale: p.preferredLocale as Locale } : null;
}

const handlers: Partial<Record<EventType, Handler>> = {
  "auth.user.locked": async (tx, e) => {
    const p = e.payload as { userId: string; lockedUntil: string };
    await queueEmailToUser(tx, e, p.userId, "auth.locked", (u) => ({ name: u.displayName, until: istTime(p.lockedUntil, u.locale) }));
  },
  "user.created": async (tx, e) => {
    const p = e.payload as { userId: string; roles: string[] };
    if (p.roles.includes("patient")) return;
    await queueEmailToUser(tx, e, p.userId, "user.welcome", (u) => ({ name: u.displayName, login: u.email ?? u.username ?? "" }));
  },
  "auth.password.changed": async (tx, e) => {
    await queueEmailToUser(tx, e, (e.payload as { userId: string }).userId, "auth.password.changed", (u) => ({ name: u.displayName }));
  },
  // Flow 1: booking confirmation.
  "appointment.created": async (tx, e) => {
    const p = e.payload as { appointmentId: string; patientId: string };
    const a = await tx.appointment.findUnique({ where: { id: p.appointmentId }, include: { doctor: { select: { nameEn: true, nameTe: true } } } });
    const c = await patientContact(tx, p.patientId);
    if (!a || !c) return;
    await queueMessage(tx, e, { channel: "whatsapp", key: "appointment.confirmed", to: c.mobile, locale: c.locale, patientId: c.id, vars: { name: c.name, doctor: (c.locale === "te" ? a.doctor?.nameTe : a.doctor?.nameEn) ?? "", time: istTime(a.slotStart.toISOString(), c.locale), ref: a.referenceCode } });
  },
  // Flow 10: patients with flagged bookings are asked to reschedule.
  "doctor.leave.created": async (tx, e) => {
    const p = e.payload as { doctorId: string; startsAt: string; endsAt: string };
    const appts = await tx.appointment.findMany({ where: { doctorId: p.doctorId, status: "booked", leaveFlaggedAt: { not: null }, slotStart: { gte: new Date(p.startsAt), lt: new Date(p.endsAt) } }, include: { doctor: { select: { nameEn: true, nameTe: true } } } });
    for (const a of appts) {
      const c = await patientContact(tx, a.patientId);
      if (!c) continue;
      await queueMessage(tx, e, { channel: "whatsapp", key: "appointment.reschedule_needed", to: c.mobile, locale: c.locale, patientId: c.id, vars: { name: c.name, doctor: (c.locale === "te" ? a.doctor?.nameTe : a.doctor?.nameEn) ?? "", date: istDate(a.slotStart.toISOString(), c.locale), ref: a.referenceCode } });
    }
  },
  "queue.token.alert": async (tx, e) => {
    const p = e.payload as { tokenId: string; number: number; ahead: number };
    const t = await tx.queueToken.findUnique({ where: { id: p.tokenId }, select: { patientId: true } });
    const c = t?.patientId ? await patientContact(tx, t.patientId) : null;
    if (!c) return;
    await queueMessage(tx, e, { channel: "whatsapp", key: "queue.alert", to: c.mobile, locale: c.locale, patientId: c.id, vars: { number: p.number, ahead: p.ahead } });
  },
  // Flow 4: report ready.
  "lab.report.released": async (tx, e) => {
    const p = e.payload as { labOrderId: string; patientId: string };
    const o = await tx.labOrder.findUnique({ where: { id: p.labOrderId }, select: { orderNo: true } });
    const c = await patientContact(tx, p.patientId);
    if (!o || !c) return;
    await queueMessage(tx, e, { channel: "whatsapp", key: "lab.report.ready", to: c.mobile, locale: c.locale, patientId: c.id, vars: { name: c.name, orderNo: o.orderNo } });
  },
  // Flow 5: pick-up code.
  "pharmacy.order.ready": async (tx, e) => {
    const p = e.payload as { pharmacyOrderId: string; patientId: string };
    const o = await tx.pharmacyOrder.findUnique({ where: { id: p.pharmacyOrderId }, select: { orderNo: true, pickupCode: true } });
    const c = await patientContact(tx, p.patientId);
    if (!o?.pickupCode || !c) return;
    await queueMessage(tx, e, { channel: "whatsapp", key: "pharmacy.pickup", to: c.mobile, locale: c.locale, patientId: c.id, vars: { name: c.name, orderNo: o.orderNo, code: o.pickupCode } });
  },
  // Flow 6: receipt and refund.
  "payment.succeeded": async (tx, e) => {
    const p = e.payload as { patientId: string; amountPaise: number; receiptNo: number };
    const c = await patientContact(tx, p.patientId);
    if (!c) return;
    await queueMessage(tx, e, { channel: "whatsapp", key: "payment.receipt", to: c.mobile, locale: c.locale, patientId: c.id, vars: { name: c.name, amount: money(p.amountPaise), receiptNo: p.receiptNo } });
  },
  "payment.refunded": async (tx, e) => {
    const p = e.payload as { patientId: string; billId: string; amountPaise: number };
    const b = await tx.bill.findUnique({ where: { id: p.billId }, select: { billNo: true } });
    const c = await patientContact(tx, p.patientId);
    if (!b || !c) return;
    await queueMessage(tx, e, { channel: "whatsapp", key: "payment.refund", to: c.mobile, locale: c.locale, patientId: c.id, vars: { name: c.name, amount: money(p.amountPaise), billNo: b.billNo } });
  },
  // Flow 7: the duty phone and the requester.
  "ambulance.requested": async (tx, e) => {
    const p = e.payload as { requestId: string; refCode: string };
    const a = await tx.ambulanceRequest.findUnique({ where: { id: p.requestId } });
    if (!a) return;
    const duty = await tx.setting.findUnique({ where: { key: "phones.ambulance_duty" } });
    const dutyMobile = typeof duty?.value === "string" && !duty.encrypted ? duty.value.replace(/\D/g, "").slice(-10) : null;
    if (dutyMobile && dutyMobile.length === 10) {
      await queueMessage(tx, e, { channel: "sms", key: "ambulance.duty", to: dutyMobile, locale: "en", vars: { ref: a.refCode, location: `${a.locationText}${a.landmark ? ` (${a.landmark})` : ""}`.slice(0, 120), mobile: a.callerMobile } });
    }
    await queueMessage(tx, e, { channel: "sms", key: "ambulance.ack", to: a.callerMobile, locale: "te", vars: { ref: a.refCode } });
  },
  "ambulance.status_changed": async (tx, e) => {
    const p = e.payload as { requestId: string; refCode: string; status: string };
    const a = await tx.ambulanceRequest.findUnique({ where: { id: p.requestId }, select: { callerMobile: true } });
    if (!a) return;
    await queueMessage(tx, e, { channel: "sms", key: "ambulance.status", to: a.callerMobile, locale: "te", vars: { ref: p.refCode, status: statusText(p.status, "te") } });
  },
  // Flow 8: the referrer hears about the status only with the patient's consent.
  "referral.status_changed": async (tx, e) => {
    const p = e.payload as { referralId: string; referrerId: string; status: string; shared: boolean };
    if (!p.shared) return;
    const [r, ref] = await Promise.all([tx.referral.findUnique({ where: { id: p.referralId }, select: { refCode: true } }), tx.referrer.findUnique({ where: { id: p.referrerId }, select: { mobile: true } })]);
    if (!r || !ref) return;
    await queueMessage(tx, e, { channel: "sms", key: "referral.status", to: ref.mobile, locale: "en", vars: { ref: r.refCode, status: statusText(p.status, "en") } });
  },
  // Flow 11: low scores alert the people who handle complaints.
  "feedback.low_score": async (tx, e) => {
    const p = e.payload as { complaintId: string; departmentId: string | null; rating: number };
    const [c, dept] = await Promise.all([tx.complaint.findUnique({ where: { id: p.complaintId }, select: { refCode: true } }), p.departmentId ? tx.department.findUnique({ where: { id: p.departmentId }, select: { nameEn: true, nameTe: true } }) : null]);
    if (!c) return;
    const people = await tx.user.findMany({ where: { status: "active", email: { not: null }, roles: { some: { role: { key: { in: ["admin", "super_admin"] } } } } }, select: { email: true, preferredLocale: true }, take: 20 });
    for (const u of people) {
      await queueMessage(tx, e, { channel: "email", key: "feedback.low", to: u.email!, locale: u.preferredLocale, vars: { rating: p.rating, dept: (u.preferredLocale === "te" ? dept?.nameTe : dept?.nameEn) ?? "General", ref: c.refCode } });
    }
  },
  // Flow 12: the enquirer gets an acknowledgement.
  "admissions.enquiry.created": async (tx, e) => {
    const p = e.payload as { enquiryId: string };
    const q = await tx.enquiry.findUnique({ where: { id: p.enquiryId }, select: { name: true, mobile: true, refCode: true } });
    if (!q) return;
    await queueMessage(tx, e, { channel: "sms", key: "admissions.enquiry.ack", to: q.mobile, locale: "te", vars: { name: q.name, ref: q.refCode } });
  },
};

export function notifyConsumer(db: { message: { findMany: (a: { where: { sourceEventId: string; status: "queued" }; select: { id: true } }) => Promise<{ id: string }[]> } }, jobs: JobsApi): ConsumerSpec {
  const enqueueFor = async (event: DomainEvent) => {
    for (const m of await db.message.findMany({ where: { sourceEventId: event.id, status: "queued" }, select: { id: true } })) await jobs.enqueueMessage(m.id);
  };
  return {
    name: "notify",
    handlers,
    afterCommit: Object.fromEntries(Object.keys(handlers).map((t) => [t, enqueueFor])),
  };
}
