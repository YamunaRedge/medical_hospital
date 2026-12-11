/**
 * Public hospital site contracts (Milestone 6): camp registration, job applications, callback
 * requests (exact estimate, outstation help, contact, referring doctors), patient data requests,
 * and the public medicine catalogue query. Request schemas are strict; `mock` is never accepted.
 */
import { z } from "zod";
import { Id, IndianMobile } from "./primitives.ts";

const Txt = (max = 500) => z.string().trim().min(1).max(max);
const OptTxt = (max = 500) => z.string().trim().min(1).max(max).nullish();
const SlugParam = z.string().regex(/^[a-z0-9-]{1,80}$/);

/** `consent`: the person ticked the notice on the form (DPDP: purpose-bound use of name and mobile). */
export const CampRegistrationInput = z.object({ name: Txt(120), mobile: IndianMobile, ageYears: z.number().int().min(0).max(120).nullish(), consent: z.literal(true) }).strict();

/** The applicant has proved the mobile with a sign-in code; the resume (PDF) was uploaded by the same account. */
export const JobApplicationInput = z.object({ name: Txt(120), email: z.string().trim().email().max(254).nullish(), resumeFileId: Id, coverNote: OptTxt(2000) }).strict();

export const CALLBACK_KINDS = ["estimate", "outstation", "contact", "referrer"] as const;
export const CallbackKind = z.enum(CALLBACK_KINDS);
export const CallbackInput = z
  .object({ kind: CallbackKind, name: Txt(120), mobile: IndianMobile, town: OptTxt(80), serviceId: Id.nullish(), message: OptTxt(2000), locale: z.enum(["te", "en"]).default("te"), consent: z.literal(true) })
  .strict();

/** Book Test store: free hospital-lab collection slots on one day (Asia/Kolkata). */
export const LabSlotQuery = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).strict();
/** Set a cart line's quantity (medicines; tests are always 1). */
export const CartQtyInput = z.object({ qty: z.number().int().min(1).max(100) }).strict();
export const CallbackUpdate = z.object({ status: z.enum(["called", "closed"]), note: OptTxt(1000) }).strict();

export const DataRequestInput = z.object({ type: z.enum(["export", "correct", "delete"]), patientId: Id.nullish(), details: OptTxt(2000) }).strict();

export const MEDICINE_FORMS = ["tablet", "capsule", "syrup", "suspension", "injection", "ointment", "cream", "gel", "drops", "inhaler", "powder", "sachet", "solution", "device", "other"] as const;
export const MedicineQuery = z
  .object({
    form: z.enum(MEDICINE_FORMS).optional(),
    q: z.string().trim().min(2).max(60).optional(),
    rx: z.enum(["yes", "no"]).optional(),
    cursor: z.string().max(200).optional(),
    limit: z.coerce.number().int().min(1).max(60).default(24),
  })
  .strict();

export const SlugOnly = z.object({ slug: SlugParam });
