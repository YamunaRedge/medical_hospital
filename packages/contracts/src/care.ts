/** Appointments, queue and patients. */
import { z } from "zod";
import { Id, IndianMobile, IsoDate, IsoDateTime, PageQuery, pageOf } from "./primitives.ts";

// ---------------------------------------------------------------- patients

export const Gender = z.enum(["male", "female", "other", "unspecified"]);

export const PatientInput = z
  .object({
    name: z.string().trim().min(2).max(120),
    nameTe: z.string().trim().min(1).max(120).nullish(),
    dob: IsoDate.nullish(),
    ageYears: z.number().int().min(0).max(130).nullish(),
    gender: Gender.default("unspecified"),
    mobile: IndianMobile,
    altMobile: IndianMobile.nullish(),
    email: z.string().trim().toLowerCase().email().max(254).nullish(),
    addressLine: z.string().trim().max(300).nullish(),
    villageTown: z.string().trim().max(120).nullish(),
    district: z.string().trim().max(120).nullish(),
    pincode: z.string().regex(/^\d{6}$/).nullish(),
    preferredLocale: z.enum(["te", "en"]).default("te"),
    /** Registering despite a likely duplicate (staff saw the candidates and confirmed). */
    confirmNotDuplicate: z.boolean().default(false),
  })
  .strict();
export type PatientInput = z.infer<typeof PatientInput>;

export const PatientUpdate = PatientInput.omit({ confirmNotDuplicate: true }).partial().strict();

export const PatientOut = z.object({
  id: Id,
  uhid: z.string(),
  name: z.string(),
  nameTe: z.string().nullable(),
  dob: IsoDate.nullable(),
  ageYears: z.number().int().nullable(),
  gender: Gender,
  mobile: z.string().nullable(),
  villageTown: z.string().nullable(),
  district: z.string().nullable(),
  preferredLocale: z.enum(["te", "en"]),
  mergedIntoId: Id.nullable(),
  createdAt: IsoDateTime,
});
export const PatientPage = pageOf(PatientOut);
export const PatientSearchQuery = PageQuery.omit({ sort: true }).extend({
  q: z.string().trim().min(2).max(100).optional().describe("Name, UHID or mobile"),
  mobile: IndianMobile.optional(),
});

export const DuplicateCandidates = z.object({
  code: z.literal("duplicate_suspected"),
  message: z.string(),
  candidates: z.array(z.object({ id: Id, uhid: z.string(), name: z.string(), dob: IsoDate.nullable(), similarity: z.number() })),
  requestId: z.string(),
});

export const FamilyLinkInput = z
  .object({
    memberPatientId: Id,
    relation: z.enum(["self", "spouse", "child", "parent", "sibling", "other"]),
  })
  .strict();
export const FamilyList = z.object({ items: z.array(z.object({ relation: z.string(), patient: PatientOut })) });

// ---------------------------------------------------------------- consents (DPDP)

export const ConsentPurpose = z.enum([
  "treatment",
  "communication_whatsapp",
  "communication_sms",
  "marketing",
  "referral_status_sharing",
  "testimonial",
  "photo",
  "research",
  "data_processing",
]);
export type ConsentPurpose = z.infer<typeof ConsentPurpose>;

/**
 * Consent notices, versioned. A consent row stores the exact version id the person saw, so a
 * later change of wording never rewrites what was agreed to. New wording = a new version id.
 */
export const CONSENT_TEXTS: Record<ConsentPurpose, Record<string, { te: string; en: string }>> = {
  treatment: {
    "treatment.v1": {
      te: "చికిత్స కోసం నా వివరాలను (పేరు, మొబైల్, ఆరోగ్య వివరాలు) నారాయణ హాస్పిటల్ ఉపయోగించడానికి అంగీకరిస్తున్నాను.",
      en: "I agree that Narayana Hospital may use my details (name, mobile, health information) to provide my care.",
    },
  },
  communication_whatsapp: {
    "communication_whatsapp.v1": {
      te: "అపాయింట్‌మెంట్ మరియు రిపోర్ట్ సమాచారం WhatsApp ద్వారా పొందడానికి అంగీకరిస్తున్నాను. ఎప్పుడైనా ఆపవచ్చు.",
      en: "I agree to receive appointment and report updates on WhatsApp. I can stop this at any time.",
    },
  },
  communication_sms: {
    "communication_sms.v1": {
      te: "అపాయింట్‌మెంట్ మరియు రిపోర్ట్ సమాచారం SMS ద్వారా పొందడానికి అంగీకరిస్తున్నాను. ఎప్పుడైనా ఆపవచ్చు.",
      en: "I agree to receive appointment and report updates by SMS. I can stop this at any time.",
    },
  },
  marketing: {
    "marketing.v1": {
      te: "ఆరోగ్య శిబిరాలు మరియు ప్యాకేజీల సమాచారం పొందడానికి అంగీకరిస్తున్నాను. ఎప్పుడైనా ఆపవచ్చు.",
      en: "I agree to receive news about health camps and packages. I can stop this at any time.",
    },
  },
  referral_status_sharing: {
    "referral_status_sharing.v1": {
      te: "నన్ను పంపిన వైద్యులతో నా చికిత్స స్థితిని పంచుకోవడానికి అంగీకరిస్తున్నాను.",
      en: "I agree that my treatment status may be shared with the doctor who referred me.",
    },
  },
  testimonial: {
    "testimonial.v1": {
      te: "నా అభిప్రాయాన్ని వెబ్‌సైట్‌లో ప్రచురించడానికి అంగీకరిస్తున్నాను.",
      en: "I agree that my feedback may be published on the website.",
    },
  },
  photo: {
    "photo.v1": {
      te: "నా ఫోటోను హాస్పిటల్ ప్రచురణలలో ఉపయోగించడానికి అంగీకరిస్తున్నాను.",
      en: "I agree that my photo may be used in hospital publications.",
    },
  },
  research: {
    "research.v1": {
      te: "పేరు తొలగించిన నా ఆరోగ్య వివరాలను పరిశోధన కోసం ఉపయోగించడానికి అంగీకరిస్తున్నాను.",
      en: "I agree that my de-identified health information may be used for research.",
    },
  },
  data_processing: {
    "data_processing.v1": {
      te: "నా వ్యక్తిగత వివరాలను DPDP చట్టం 2023 ప్రకారం ప్రాసెస్ చేయడానికి అంగీకరిస్తున్నాను.",
      en: "I agree to the processing of my personal data under the DPDP Act 2023.",
    },
  },
};

export const ConsentGive = z
  .object({
    purpose: ConsentPurpose,
    textVersion: z.string().regex(/^[a-z_]+\.v\d+$/),
    locale: z.enum(["te", "en"]),
    channel: z.enum(["web", "portal", "counter", "phone", "whatsapp", "sms", "qr", "email", "push"]),
  })
  .strict()
  .refine((c) => Boolean(CONSENT_TEXTS[c.purpose]?.[c.textVersion]), { message: "unknown notice version for this purpose", path: ["textVersion"] });

export const ConsentOut = z.object({
  id: Id,
  purpose: ConsentPurpose,
  textVersion: z.string(),
  locale: z.enum(["te", "en"]),
  channel: z.string(),
  givenAt: IsoDateTime,
  withdrawnAt: IsoDateTime.nullable(),
  active: z.boolean(),
});
export const ConsentList = z.object({ items: z.array(ConsentOut) });
export const ConsentNotices = z.object({ items: z.array(z.object({ purpose: ConsentPurpose, textVersion: z.string(), te: z.string(), en: z.string() })) });

// ---------------------------------------------------------------- appointments

export const BookingSource = z.enum(["web", "whatsapp", "call", "walkin", "referral", "reception", "portal"]);
export const AppointmentStatus = z.enum(["booked", "checked_in", "in_consult", "completed", "no_show", "cancelled"]);

export const SlotQuery = z.object({ doctorId: Id, date: IsoDate });
export const Slot = z.object({
  start: IsoDateTime,
  end: IsoDateTime,
  status: z.enum(["available", "booked", "past", "cutoff", "full"]),
  room: z.string(),
  departmentId: Id,
});
export const SlotDay = z.object({
  doctorId: Id,
  date: IsoDate,
  closedReason: z.enum(["holiday", "leave", "no_schedule"]).nullable(),
  slots: z.array(Slot),
  bookedCount: z.number().int(),
  maxTokens: z.number().int(),
});

export const BookAppointment = z
  .object({
    doctorId: Id,
    departmentId: Id,
    slotStart: IsoDateTime,
    reason: z.string().trim().max(500).nullish(),
    /** Staff: the patient. Patients: themselves (omit) or a linked family member. */
    patientId: Id.optional(),
    /** Patients without a record yet: their registration details (duplicate detection applies). */
    newPatient: PatientInput.omit({ confirmNotDuplicate: true, mobile: true }).optional(),
    source: BookingSource.optional(),
  })
  .strict();

export const AppointmentOut = z.object({
  id: Id,
  referenceCode: z.string(),
  patientId: Id,
  departmentId: Id,
  doctorId: Id.nullable(),
  slotStart: IsoDateTime,
  slotEnd: IsoDateTime,
  status: AppointmentStatus,
  source: BookingSource,
  reason: z.string().nullable(),
  checkedInAt: IsoDateTime.nullable(),
  cancelledAt: IsoDateTime.nullable(),
  leaveFlagged: z.boolean(),
  queueTokenNumber: z.number().int().nullable(),
  createdAt: IsoDateTime,
});
export const AppointmentPage = pageOf(AppointmentOut);
export const AppointmentListQuery = PageQuery.omit({ sort: true }).extend({
  date: IsoDate.optional(),
  departmentId: Id.optional(),
  doctorId: Id.optional(),
  status: AppointmentStatus.optional(),
  patientId: Id.optional(),
});
export const RefParam = z.object({ ref: z.string().regex(/^[A-Z0-9-]{6,20}$/) });
export const Reschedule = z.object({ slotStart: IsoDateTime, doctorId: Id.optional() }).strict();
export const Cancel = z.object({ reason: z.string().trim().max(300).nullish() }).strict();
export const BulkStatus = z
  .object({ ids: z.array(Id).min(1).max(200), status: z.enum(["no_show", "completed", "cancelled"]), reason: z.string().max(300).nullish() })
  .strict();
export const BulkResult = z.object({ updated: z.number().int(), skipped: z.array(z.object({ id: Id, reason: z.string() })) });
export const WaitlistJoin = z.object({ departmentId: Id, doctorId: Id.nullish(), preferredDate: IsoDate, patientId: Id.optional() }).strict();
export const WaitlistOut = z.object({ id: Id, departmentId: Id, doctorId: Id.nullable(), preferredDate: IsoDate, status: z.enum(["waiting", "offered", "booked", "expired"]) });

// ---------------------------------------------------------------- queue

export const QueueTokenStatus = z.enum(["waiting", "called", "serving", "skipped", "done"]);
export const IssueToken = z
  .object({ departmentId: Id, patientId: Id.nullish(), doctorId: Id.nullish(), appointmentId: Id.nullish(), alertOptIn: z.boolean().default(false) })
  .strict();
export const TokenOut = z.object({
  id: Id,
  departmentId: Id,
  serviceDate: IsoDate,
  number: z.number().int(),
  status: QueueTokenStatus,
  doctorId: Id.nullable(),
  counter: z.string().nullable(),
  issuedAt: IsoDateTime,
  calledAt: IsoDateTime.nullable(),
  completedAt: IsoDateTime.nullable(),
});
export const CallNext = z.object({ counter: z.string().trim().min(1).max(20).nullish(), doctorId: Id.nullish() }).strict();
export const QueueStatus = z.object({
  departmentId: Id,
  serviceDate: IsoDate,
  nowServing: z.array(z.object({ number: z.number().int(), counter: z.string().nullable() })),
  waiting: z.number().int(),
  avgConsultSeconds: z.number().int().describe("Rolling average from today's completed consultations (or the schedule's slot length until there are any)"),
  avgSource: z.enum(["today", "recent", "schedule"]),
  estimatedWaitMinutesForNext: z.number().int(),
  updatedAt: IsoDateTime,
});
export const DeptParam = z.object({ departmentId: Id });
export const TokenPosition = z.object({ token: TokenOut, ahead: z.number().int(), estimatedWaitMinutes: z.number().int() });
