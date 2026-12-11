/**
 * Domain B request contracts: visits and orders, lab, pharmacy, billing and payments, stores,
 * ambulance, referrals, feedback, blood bank, college admissions, analytics. All request
 * schemas are strict (no mass assignment; `mock` is never accepted). Money is integer paise.
 */
import { z } from "zod";
import { Id, IndianMobile, IsoDate, IsoDateTime, OptEmail, Paise, PageQuery, PersonName } from "./primitives.ts";

const Txt = (max = 500) => z.string().trim().min(1).max(max);
const OptTxt = (max = 500) => z.string().trim().min(1).max(max).nullish();
/** Optional Telugu/English pairs are both given or both left out (a database rule too). */
const pair = (base: string) => ({
  check: (o: Record<string, unknown>) => (o[`${base}Te`] === null || o[`${base}Te`] === undefined) === (o[`${base}En`] === null || o[`${base}En`] === undefined),
  msg: { message: `${base}Te and ${base}En go together`, path: [`${base}En`] },
});

// ---------------------------------------------------------------- visits, orders, prescriptions

export const WalkInVisit = z.object({ patientId: Id, departmentId: Id, doctorId: Id.nullish(), type: z.enum(["walkin", "emergency", "camp"]).default("walkin") }).strict();
export const ConsultationNoteInput = z.object({ body: Txt(20_000) }).strict();
export const PrescriptionLine = z
  .object({
    medicineId: Id.nullish(),
    freeText: OptTxt(200),
    dose: Txt(60),
    frequency: Txt(60),
    durationDays: z.number().int().min(1).max(365),
    quantity: z.number().int().min(1).max(1000),
    instructionsTe: OptTxt(300),
    instructionsEn: OptTxt(300),
  })
  .strict()
  .refine((l) => l.medicineId || l.freeText, { message: "medicineId or freeText is required" })
  .refine(pair("instructions").check, pair("instructions").msg);
export const CompleteVisit = z
  .object({
    labTestIds: z.array(Id).max(50).default([]),
    packageIds: z.array(Id).max(10).default([]),
    prescription: z.array(PrescriptionLine).max(40).default([]),
    followUpDate: IsoDate.nullish(),
    followUpNoteTe: OptTxt(300),
    followUpNoteEn: OptTxt(300),
  })
  .strict()
  .refine(pair("followUpNote").check, pair("followUpNote").msg);
export const VisitListQuery = PageQuery.omit({ sort: true }).extend({ date: IsoDate.optional(), doctorId: Id.optional(), departmentId: Id.optional(), status: z.enum(["open", "completed", "cancelled"]).optional() });

// ---------------------------------------------------------------- lab

export const LabListQuery = PageQuery.omit({ sort: true }).extend({ status: z.enum(["created", "awaiting_payment", "scheduled", "sample_collected", "processing", "result_entered", "verified", "released", "cancelled"]).optional(), patientId: Id.optional() });
export const CollectSample = z.object({ sampleType: Txt(60), barcode: z.string().regex(/^[A-Z0-9-]{6,32}$/).optional() }).strict();
export const EnterResults = z
  .object({
    items: z
      .array(z.object({ labOrderItemId: Id, values: z.array(z.object({ name: Txt(100), value: Txt(100), unit: OptTxt(30), refRange: OptTxt(60), flag: z.enum(["normal", "low", "high", "critical"]).optional() }).strict()).min(1).max(100) }).strict())
      .min(1)
      .max(50),
  })
  .strict();
export const AttachReport = z.object({ fileId: Id }).strict();

// ---------------------------------------------------------------- pharmacy

const MedicineFields = z
  .object({
    sku: z.string().regex(/^[A-Z0-9-]{3,30}$/),
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
    genericName: Txt(200),
    brandName: Txt(200),
    brandNameTe: Txt(200),
    strength: Txt(60),
    form: z.enum(["tablet", "capsule", "syrup", "suspension", "injection", "ointment", "cream", "gel", "drops", "inhaler", "powder", "sachet", "solution", "device", "other"]),
    packSize: OptTxt(60),
    rxRequired: z.boolean().default(false),
    scheduleClass: OptTxt(10),
    hsnCode: z.string().regex(/^\d{4,8}$/),
    gstRateBp: z.number().int().min(0).max(2800),
    mrpPaise: Paise,
    reorderLevel: z.number().int().min(0).max(100_000).default(10),
    descriptionTe: OptTxt(2000),
    descriptionEn: OptTxt(2000),
  })
  .strict();
export const MedicineInput = MedicineFields.refine(pair("description").check, pair("description").msg);
export const MedicineUpdate = MedicineFields.partial().strict().refine(pair("description").check, pair("description").msg);
export const ReceiveStock = z
  .object({ medicineId: Id, batchNo: z.string().regex(/^[A-Za-z0-9-]{2,30}$/), expiryDate: IsoDate, qty: z.number().int().min(1).max(100_000), costPaise: Paise, mrpPaise: Paise })
  .strict();
export const AdjustStock = z.object({ batchId: Id, qtyDelta: z.number().int().min(-100_000).max(100_000).refine((n) => n !== 0, "non-zero"), reason: Txt(200) }).strict();
export const PharmacyListQuery = PageQuery.omit({ sort: true }).extend({ status: z.enum(["created", "rx_pending", "rx_verified", "rx_rejected", "awaiting_payment", "paid", "ready", "collected", "cancelled", "expired"]).optional() });
export const VerifyRx = z.object({ approve: z.boolean(), rejectReason: OptTxt(300) }).strict().refine((v) => v.approve || v.rejectReason, { message: "a reason is needed to reject", path: ["rejectReason"] });
export const SubstituteItem = z.object({ itemId: Id, substituteMedicineId: Id }).strict();
export const CollectOrder = z.object({ pickupCode: z.string().regex(/^[A-Z0-9]{6}$/) }).strict();
export const SubstitutionInput = z.object({ medicineId: Id, substituteMedicineId: Id, noteTe: OptTxt(300), noteEn: OptTxt(300) }).strict().refine(pair("note").check, pair("note").msg);

// ---------------------------------------------------------------- billing and payments

export const BillListQuery = PageQuery.omit({ sort: true }).extend({ status: z.enum(["open", "partially_paid", "paid", "cancelled", "refunded"]).optional(), patientId: Id.optional() });
export const AddBillLine = z
  .object({ type: z.enum(["consultation", "test", "medicine", "package", "other"]), description: Txt(200), qty: z.number().int().min(1).max(1000), unitPricePaise: Paise, gstPaise: Paise.default(0) })
  .strict();
export const CounterPayment = z.object({ method: z.enum(["cash", "counter", "upi", "card", "scheme"]), amountPaise: z.number().int().positive(), counter: z.string().trim().min(1).max(20).default("main") }).strict();
export const CreateIntent = z.object({ billId: Id }).strict();
export const RefundInput = z.object({ amountPaise: z.number().int().positive(), reason: Txt(300) }).strict();
export const ClaimInput = z.object({ billId: Id, schemeId: Id.nullish(), insurerId: Id.nullish(), amountClaimedPaise: z.number().int().positive(), notes: OptTxt(1000) }).strict();
export const ClaimUpdate = z.object({ status: z.enum(["draft", "submitted", "query", "approved", "rejected", "settled"]), claimNo: OptTxt(60), amountApprovedPaise: Paise.nullish(), notes: OptTxt(1000) }).strict();
export const CashCloseInput = z.object({ date: IsoDate, counter: z.string().trim().min(1).max(20), countedPaise: Paise, notes: OptTxt(500) }).strict();
export const ExportQuery = z.object({ from: IsoDate, to: IsoDate });

// ---------------------------------------------------------------- stores (Book Test / Pharmacy)

export const StoreKindParam = z.object({ kind: z.enum(["lab", "pharmacy"]) });
export const CartItemInput = z
  .object({ labTestId: Id.nullish(), packageId: Id.nullish(), medicineId: Id.nullish(), qty: z.number().int().min(1).max(100).default(1), forPatientId: Id.nullish() })
  .strict()
  .refine((i) => [i.labTestId, i.packageId, i.medicineId].filter(Boolean).length === 1, { message: "exactly one of labTestId, packageId, medicineId" });
/**
 * Store checkout. Book Test (kind "lab") also needs the contact's full name (the API rejects a lab
 * checkout without one); the email is optional. The mobile is the account's OTP-verified number.
 */
export const Checkout = z.object({ payMode: z.enum(["online", "counter"]), patientId: Id.optional(), slotStart: IsoDateTime.nullish(), rxFileId: Id.nullish(), contactName: PersonName.optional(), contactEmail: OptEmail }).strict();

// ---------------------------------------------------------------- ambulance, referrals, feedback, blood bank

export const AmbulanceRequestInput = z
  .object({
    callerName: Txt(120),
    callerMobile: IndianMobile,
    locationText: Txt(300),
    landmark: OptTxt(200),
    lat: z.number().min(-90).max(90).nullish(),
    lng: z.number().min(-180).max(180).nullish(),
    condition: OptTxt(300),
  })
  .strict();
export const AmbulanceStatusQuery = z.object({ mobile: IndianMobile });
export const AmbulanceUpdate = z.object({ status: z.enum(["dispatched", "arrived", "completed", "cancelled"]), vehicleId: Id.nullish(), driverId: Id.nullish() }).strict();
export const ReferralInput = z
  .object({ patientName: Txt(120), patientMobile: IndianMobile, patientAgeYears: z.number().int().min(0).max(130).nullish(), departmentId: Id.nullish(), reason: Txt(1000) })
  .strict();
export const ReferralUpdate = z.object({ status: z.enum(["accepted", "registered", "seen", "closed", "rejected"]), patientId: Id.nullish() }).strict();
export const FeedbackInput = z
  .object({ departmentId: Id.nullish(), rating: z.number().int().min(1).max(5), comment: OptTxt(2000), channel: z.enum(["qr", "web", "portal", "whatsapp", "counter"]).default("qr"), contactName: OptTxt(120), contactMobile: IndianMobile.nullish() })
  .strict();
export const ComplaintUpdate = z.object({ status: z.enum(["in_progress", "resolved", "closed"]), resolution: OptTxt(2000), assignedToId: Id.nullish() }).strict();
export const BloodGroup = z.enum(["A_POS", "A_NEG", "B_POS", "B_NEG", "AB_POS", "AB_NEG", "O_POS", "O_NEG"]);
export const BloodStockUpdate = z.object({ group: BloodGroup, units: z.number().int().min(0).max(10_000) }).strict();
export const DonorInput = z.object({ name: Txt(120), mobile: IndianMobile, group: BloodGroup, ageYears: z.number().int().min(18).max(65), town: Txt(80), consentContact: z.literal(true) }).strict();
export const BloodRequestInput = z.object({ patientName: Txt(120), group: BloodGroup, unitsNeeded: z.number().int().min(1).max(20), ward: OptTxt(60), contactMobile: IndianMobile, urgency: z.enum(["routine", "urgent", "emergency"]) }).strict();
export const BloodRequestUpdate = z.object({ status: z.enum(["arranging", "fulfilled", "closed"]) }).strict();

// ---------------------------------------------------------------- college admissions

export const CourseInput = z
  .object({
    slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
    level: z.enum(["ug", "pg", "superspeciality", "nursing", "paramedical", "pharmacy", "other"]),
    nameTe: Txt(200),
    nameEn: Txt(200),
    durationTe: Txt(80),
    durationEn: Txt(80),
    eligibilityTe: Txt(2000),
    eligibilityEn: Txt(2000),
    sortOrder: z.number().int().min(0).max(10_000).default(0),
    published: z.boolean().default(false),
  })
  .strict();
export const IntakeInput = z.object({ courseId: Id, academicYear: z.number().int().min(2020).max(2100), quota: Txt(60), seats: z.number().int().min(1).max(5000), annualFeePaise: Paise.nullish(), hostelFeePaise: Paise.nullish() }).strict();
export const EnquiryInput = z.object({ courseId: Id.nullish(), name: Txt(120), mobile: IndianMobile, email: z.string().email().max(254).nullish(), message: OptTxt(2000), source: z.enum(["website", "walkin", "phone", "fair"]).default("website") }).strict();
export const ApplicationInput = z
  .object({
    courseId: Id,
    applicantName: Txt(120),
    dob: IsoDate.nullish(),
    gender: z.enum(["male", "female", "other", "unspecified"]).default("unspecified"),
    mobile: IndianMobile,
    email: z.string().email().max(254).nullish(),
    address: OptTxt(500),
    examName: OptTxt(60),
    examRank: z.number().int().min(1).max(10_000_000).nullish(),
    documentFileIds: z.array(z.object({ fileId: Id, docType: Txt(60) }).strict()).max(10).default([]),
  })
  .strict();
export const AdmissionsUpdate = z.object({ status: z.enum(["new", "contacted", "closed", "under_review", "shortlisted", "rejected", "admitted", "withdrawn"]) }).strict();

// ---------------------------------------------------------------- analytics

export const AnalyticsQuery = z.object({ from: IsoDate, to: IsoDate, metric: z.string().regex(/^[a-z_.]{2,60}$/).optional() });

export const AnyRecord = z.record(z.unknown());
export const AnyList = z.object({ items: z.array(z.record(z.unknown())), nextCursor: z.string().nullable().optional() });
