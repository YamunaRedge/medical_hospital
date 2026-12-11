import { z } from "zod";

/** Money is always integer paise (1 INR = 100 paise). Never floats. */
/** Money columns are Postgres `integer` (ASSUMPTIONS: about ₹2.14 crore per row), so the contract
 *  must stop at the same bound, or an accepted amount overflows on insert. Rollups use BigInt. */
export const PAISE_MAX = 2_147_483_647;
export const Paise = z.number().int().nonnegative().max(PAISE_MAX).describe("Amount in integer paise");
export type Paise = z.infer<typeof Paise>;

/** Signed paise, for ledger deltas, refunds and variances (same Int32 bounds). */
export const PaiseDelta = z.number().int().min(-PAISE_MAX - 1).max(PAISE_MAX);

export const Locale = z.enum(["te", "en"]);
export type Locale = z.infer<typeof Locale>;

/** Public-facing text always has both Telugu and English. */
export const LocalizedText = z.object({
  te: z.string().trim().min(1),
  en: z.string().trim().min(1),
});
export type LocalizedText = z.infer<typeof LocalizedText>;

export const Id = z.string().min(1).max(64);

/** ISO-8601 instant in UTC, e.g. 2026-11-03T04:30:00.000Z. */
export const IsoDateTime = z.string().datetime({ offset: false });

/** Calendar date (Asia/Kolkata business day), e.g. 2026-11-03. */
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected YYYY-MM-DD");

/** Indian mobile number, normalised to 10 digits starting 6-9. */
export const IndianMobile = z
  .string()
  .transform((v) => v.replace(/[\s-]/g, "").replace(/^(\+91|0091|91(?=\d{10}$)|0(?=\d{10}$))/, ""))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a 10-digit mobile number"));

/**
 * A person's full name: 2 to 60 characters, letters (any script, with Telugu vowel signs and the
 * zero-width joiners Telugu text uses) and single spaces only. Leading/trailing spaces are trimmed.
 */
export const PERSON_NAME = /^[\p{L}\p{M}‌‍]+(?: [\p{L}\p{M}‌‍]+)*$/u;
export const PersonName = z
  .string()
  .trim()
  .min(2, "Name must be 2 to 60 characters")
  .max(60, "Name must be 2 to 60 characters")
  .regex(PERSON_NAME, "Use letters and spaces only");

/** An optional email: null or left out means none; when given it must be a valid address. */
export const OptEmail = z.string().trim().toLowerCase().email("Enter a valid email address").max(254).nullish();

export const Uhid =z.string().regex(/^NMH-\d{4}-\d{6}$/, "UHID format NMH-YYYY-NNNNNN");

/** Cursor pagination query (all list endpoints). */
export const PageQuery = z.object({
  cursor: z.string().min(1).max(512).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sort: z
    .string()
    .regex(/^-?[a-zA-Z][a-zA-Z0-9_]*$/)
    .optional()
    .describe("Field name; prefix with - for descending"),
});
export type PageQuery = z.infer<typeof PageQuery>;

export const pageOf = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    items: z.array(item),
    nextCursor: z.string().nullable(),
  });
