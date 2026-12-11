/**
 * Catalog contracts (content that admins edit). Every public text is a Telugu + English pair
 * (xxxTe / xxxEn). Optional pairs must be both filled or both empty (the database enforces the
 * same with *_pair CHECKs). Request schemas are strict: unknown fields (e.g. `mock`) are refused.
 */
import { z } from "zod";
import { Id, IsoDate, IsoDateTime, LocalizedText, Paise, pageOf } from "./primitives.ts";

const T = (max = 200) => z.string().trim().min(1).max(max);
const Long = T(20_000);
const Opt = (max = 20_000) => z.string().trim().min(1).max(max).nullish();
const Slug = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "lower-case words joined by hyphens").max(80);
const Sort = z.number().int().min(0).max(100_000).default(0);
const Bool = z.boolean().default(false);
const OptId = Id.nullish();
const LocalizedList = z.array(LocalizedText).max(50).nullish();

/** Optional te/en pairs: both or neither. */
function pairs<S extends z.ZodRawShape>(shape: S) {
  const bases = Object.keys(shape)
    .filter((k) => k.endsWith("Te") && `${k.slice(0, -2)}En` in shape)
    .map((k) => k.slice(0, -2));
  return z
    .object(shape)
    .strict()
    .superRefine((v, ctx) => {
      for (const b of bases) {
        const te = (v as Record<string, unknown>)[`${b}Te`];
        const en = (v as Record<string, unknown>)[`${b}En`];
        if ((te === null || te === undefined) !== (en === null || en === undefined)) {
          ctx.addIssue({ code: "custom", path: [te ? `${b}En` : `${b}Te`], message: "Telugu and English must both be filled (or both empty)" });
        }
      }
    });
}

export const DepartmentInput = pairs({
  slug: Slug,
  nameTe: T(),
  nameEn: T(),
  summaryTe: T(600),
  summaryEn: T(600),
  overviewTe: Opt(),
  overviewEn: Opt(),
  conditions: LocalizedList,
  technology: LocalizedList,
  categoryKey: z.enum(["medical", "surgical", "diagnostic", "emergency", "support"]),
  iconKey: Opt(60),
  opdPhone: Opt(30),
  heroMediaId: OptId,
  hodDoctorId: OptId,
  featured: Bool,
  sortOrder: Sort,
});

export const DoctorInput = pairs({
  slug: Slug,
  nameTe: T(),
  nameEn: T(),
  designationTe: Opt(200),
  designationEn: Opt(200),
  gender: z.enum(["male", "female", "other", "unspecified"]).default("unspecified"),
  qualificationsTe: T(400),
  qualificationsEn: T(400),
  registrationNo: Opt(60),
  registrationCouncilTe: Opt(200),
  registrationCouncilEn: Opt(200),
  experienceYears: z.number().int().min(0).max(70).default(0),
  languages: z.array(z.enum(["te", "en", "hi", "ta", "kn", "ur", "or"])).min(1).max(8).default(["te", "en"]),
  aboutTe: Opt(),
  aboutEn: Opt(),
  expertise: LocalizedList,
  procedures: LocalizedList,
  education: z.array(LocalizedText.extend({ year: z.number().int().min(1950).max(2100).nullish() })).max(20).nullish(),
  consultationFeePaise: Paise.default(0),
  photoMediaId: OptId,
  featured: Bool,
  sortOrder: Sort,
  departmentIds: z.array(Id).min(1).max(5),
  primaryDepartmentId: Id,
});

export const ServiceInput = pairs({
  slug: Slug,
  categoryId: Id,
  departmentId: OptId,
  nameTe: T(),
  nameEn: T(),
  summaryTe: T(600),
  summaryEn: T(600),
  whoNeedsTe: Opt(),
  whoNeedsEn: Opt(),
  howDoneTe: Opt(),
  howDoneEn: Opt(),
  preparationTe: Opt(),
  preparationEn: Opt(),
  aftercareTe: Opt(),
  aftercareEn: Opt(),
  stayTe: Opt(),
  stayEn: Opt(),
  schemeCoverageTe: Opt(),
  schemeCoverageEn: Opt(),
  priceMinPaise: Paise.nullish(),
  priceMaxPaise: Paise.nullish(),
  procedureChips: LocalizedList,
  heroMediaId: OptId,
  featured: Bool,
  sortOrder: Sort,
  doctorIds: z.array(Id).max(50).default([]),
  labTestIds: z.array(Id).max(50).default([]),
});

export const PackageItemInput = z
  .object({ labTestId: OptId, groupTe: T(), groupEn: T(), labelTe: Opt(200), labelEn: Opt(200), sortOrder: Sort })
  .strict();

export const PackageInput = pairs({
  slug: Slug,
  nameTe: T(),
  nameEn: T(),
  purposeKey: z.string().regex(/^[a-z_]{2,40}$/),
  summaryTe: T(600),
  summaryEn: T(600),
  whoForTe: Opt(),
  whoForEn: Opt(),
  stepsTe: Opt(),
  stepsEn: Opt(),
  pricePaise: Paise,
  mrpPaise: Paise.nullish(),
  fastingHours: z.number().int().min(0).max(48).nullish(),
  reportHours: z.number().int().min(0).max(720).nullish(),
  heroMediaId: OptId,
  featured: Bool,
  sortOrder: Sort,
  items: z.array(PackageItemInput).max(200).default([]),
  departmentIds: z.array(Id).max(20).default([]),
});

export const LabTestInput = pairs({
  code: z.string().regex(/^[A-Z0-9-]{2,30}$/),
  slug: Slug,
  categoryId: Id,
  nameTe: T(),
  nameEn: T(),
  sampleTypeTe: T(),
  sampleTypeEn: T(),
  preparationTe: Opt(),
  preparationEn: Opt(),
  fastingHours: z.number().int().min(0).max(48).nullish(),
  turnaroundHours: z.number().int().min(1).max(720),
  pricePaise: Paise,
});

export const SchemeInput = pairs({
  slug: Slug,
  kind: z.enum(["government", "employer", "insurance"]),
  nameTe: T(),
  nameEn: T(),
  summaryTe: T(600),
  summaryEn: T(600),
  eligibilityTe: Opt(),
  eligibilityEn: Opt(),
  documentsTe: Opt(),
  documentsEn: Opt(),
  helpdeskPhone: Opt(30),
  logoMediaId: OptId,
  sortOrder: Sort,
});

export const InsurerInput = pairs({
  slug: Slug,
  nameTe: T(),
  nameEn: T(),
  tpaName: Opt(200),
  cashless: Bool,
  logoMediaId: OptId,
  sortOrder: Sort,
});

export const FaqInput = pairs({
  scope: z.enum(["general", "department", "doctor", "service", "college"]),
  groupKey: z.string().regex(/^[a-z0-9_.-]{2,60}$/),
  departmentId: OptId,
  doctorId: OptId,
  serviceId: OptId,
  questionTe: T(500),
  questionEn: T(500),
  answerTe: Long,
  answerEn: Long,
  sortOrder: Sort,
});

export const BannerInput = pairs({
  placement: z.string().regex(/^[a-z0-9_.-]{2,60}$/).default("popup.poster"),
  titleTe: Opt(200),
  titleEn: Opt(200),
  bodyTe: Opt(1000),
  bodyEn: Opt(1000),
  ctaLabelTe: Opt(80),
  ctaLabelEn: Opt(80),
  // A site path, an https URL, or a site action the poster pop-up handles: book_test, book_appointment[:<department slug>].
  ctaHref: z
    .string()
    .regex(/^(\/[^\s]*|https:\/\/[^\s]+|book_test|book_appointment(:[a-z0-9]+(-[a-z0-9]+)*)?)$/, "a site path (/...), an https URL, book_test or book_appointment[:department]")
    .max(500)
    .nullish(),
  mediaId: OptId,
  startsAt: IsoDateTime.nullish(),
  endsAt: IsoDateTime.nullish(),
  sortOrder: Sort,
  carouselIntervalMs: z.number().int().min(1000).max(60000).nullish().default(5000),
  carouselTransitionMs: z.number().int().min(0).max(5000).nullish().default(1400),
  carouselAutoplay: z.boolean().nullish().default(true),
  carouselArrows: z.boolean().nullish().default(false),
  carouselIndicators: z.boolean().nullish().default(false),
});

export const GalleryItemInput = pairs({
  mediaId: Id,
  site: z.enum(["hospital", "college"]),
  category: z.string().regex(/^[a-z0-9_-]{2,40}$/),
  captionTe: Opt(300),
  captionEn: Opt(300),
  sortOrder: Sort,
});

export const CampInput = pairs({
  slug: Slug,
  titleTe: T(),
  titleEn: T(),
  descriptionTe: Long,
  descriptionEn: Long,
  venueTe: T(),
  venueEn: T(),
  townTe: T(),
  townEn: T(),
  startsAt: IsoDateTime,
  endsAt: IsoDateTime,
  capacity: z.number().int().positive().nullish(),
  mediaId: OptId,
});

export const JobInput = pairs({
  slug: Slug,
  titleTe: T(),
  titleEn: T(),
  departmentTe: T(),
  departmentEn: T(),
  descriptionTe: Long,
  descriptionEn: Long,
  requirementsTe: Opt(),
  requirementsEn: Opt(),
  locationTe: T(),
  locationEn: T(),
  employmentType: z.enum(["full_time", "part_time", "contract", "internship"]),
  openings: z.number().int().min(1).max(500).default(1),
  closesAt: IsoDateTime.nullish(),
});

export const ContentBlockInput = pairs({
  key: z.string().regex(/^[a-z0-9_.-]{2,80}$/),
  pageId: OptId,
  type: z.enum(["richtext", "plain", "list", "table"]),
  te: Long,
  en: Long,
  sortOrder: Sort,
});

/** The 13 versioned (draft -> publish -> rollback) types and their admin path segment. */
export const VERSIONED_TYPES = {
  departments: { entity: "Department", input: DepartmentInput },
  doctors: { entity: "Doctor", input: DoctorInput },
  services: { entity: "Service", input: ServiceInput },
  packages: { entity: "Package", input: PackageInput },
  "lab-tests": { entity: "LabTest", input: LabTestInput },
  schemes: { entity: "Scheme", input: SchemeInput },
  insurers: { entity: "Insurer", input: InsurerInput },
  faqs: { entity: "Faq", input: FaqInput },
  banners: { entity: "Banner", input: BannerInput },
  gallery: { entity: "GalleryItem", input: GalleryItemInput },
  camps: { entity: "Camp", input: CampInput },
  jobs: { entity: "Job", input: JobInput },
  "content-blocks": { entity: "ContentBlock", input: ContentBlockInput },
} as const;
export type VersionedType = keyof typeof VERSIONED_TYPES;

// ---------------------------------------------------------------- admin responses (generic)

export const VersionInfo = z.object({
  version: z.number().int(),
  status: z.enum(["draft", "published", "superseded"]),
  createdAt: IsoDateTime,
  createdById: Id.nullable(),
  publishedAt: IsoDateTime.nullable(),
});

export const AdminCatalogItem = z.object({
  id: Id,
  status: z.enum(["draft", "published", "archived"]),
  publishedAt: IsoDateTime.nullable(),
  /** The live (published) fields. Null for an entity that was never published. */
  live: z.record(z.unknown()).nullable(),
  /** The newest unpublished draft, if any. */
  draft: z.object({ version: z.number().int(), data: z.record(z.unknown()), previewToken: z.string() }).nullable(),
  versions: z.array(VersionInfo),
});
export const AdminCatalogPage = pageOf(z.object({ id: Id, status: z.enum(["draft", "published", "archived"]), title: z.string(), hasDraft: z.boolean(), publishedAt: IsoDateTime.nullable(), updatedAt: IsoDateTime }));
export const RollbackRequest = z.object({ toVersion: z.number().int().positive().optional().describe("Default: the version published before the current one") }).strict();

// ---------------------------------------------------------------- plain CRUD (not versioned)

export const ServiceCategoryInput = z.object({ slug: Slug, nameTe: T(), nameEn: T(), iconKey: Opt(60), sortOrder: Sort }).strict();
export const LabCategoryInput = z.object({ slug: Slug, nameTe: T(), nameEn: T(), sortOrder: Sort }).strict();

export const ScheduleInput = z
  .object({
    doctorId: Id,
    departmentId: Id,
    weekday: z.number().int().min(0).max(6).describe("0 = Sunday (Asia/Kolkata)"),
    startMinute: z.number().int().min(0).max(1439).describe("Minutes after local midnight"),
    endMinute: z.number().int().min(1).max(1440),
    room: T(40),
    floorTe: T(80),
    floorEn: T(80),
    slotMinutes: z.number().int().min(5).max(120).default(10),
    maxTokens: z.number().int().min(1).max(500).default(40),
    validFrom: IsoDate.nullish(),
    validTo: IsoDate.nullish(),
  })
  .strict()
  .refine((s) => s.startMinute < s.endMinute, { message: "start must be before end", path: ["endMinute"] });

export const LeaveInput = pairs({ doctorId: Id, startsAt: IsoDateTime, endsAt: IsoDateTime, reasonTe: Opt(300), reasonEn: Opt(300) }).refine((l) => l.startsAt < l.endsAt, {
  message: "start must be before end",
  path: ["endsAt"],
});

export const HolidayInput = z.object({ date: IsoDate, nameTe: T(), nameEn: T(), emergencyOnly: z.boolean().default(true) }).strict();

export const MediaAssetInput = z
  .object({
    fileId: Id,
    altTe: T(300),
    altEn: T(300),
    focalX: z.number().min(0).max(1).default(0.5),
    focalY: z.number().min(0).max(1).default(0.5),
    width: z.number().int().positive(),
    height: z.number().int().positive(),
    category: z.string().regex(/^[a-z0-9_-]{2,40}$/).nullish(),
  })
  .strict();

export const SynonymInput = z
  .object({
    term: z.string().trim().toLowerCase().min(2).max(80),
    locale: z.enum(["te", "en"]),
    targetType: z.enum(["department", "service", "labtest", "doctor"]),
    targetSlug: Slug,
  })
  .strict();

export const PLAIN_TYPES = {
  "service-categories": { entity: "ServiceCategory", input: ServiceCategoryInput },
  "lab-categories": { entity: "LabCategory", input: LabCategoryInput },
  schedules: { entity: "DoctorSchedule", input: ScheduleInput },
  leaves: { entity: "DoctorLeave", input: LeaveInput },
  holidays: { entity: "Holiday", input: HolidayInput },
  media: { entity: "MediaAsset", input: MediaAssetInput },
  synonyms: { entity: "SearchSynonym", input: SynonymInput },
} as const;
export type PlainType = keyof typeof PLAIN_TYPES;

export const PlainItem = z.record(z.unknown());
export const PlainList = z.object({ items: z.array(z.record(z.unknown())) });

// ---------------------------------------------------------------- public

export const PublicList = z.object({ items: z.array(z.record(z.unknown())), cached: z.boolean().optional() });
export const PublicItem = z.record(z.unknown());

export const SearchQuery = z.object({
  q: z.string().trim().min(1).max(100),
  types: z
    .string()
    .regex(/^(department|doctor|service|labtest|faq)(,(department|doctor|service|labtest|faq))*$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});
export const SearchHit = z.object({
  type: z.enum(["department", "doctor", "service", "labtest", "faq"]),
  id: Id,
  slug: z.string().nullable(),
  titleTe: z.string(),
  titleEn: z.string(),
  score: z.number(),
  via: z.enum(["synonym", "fulltext", "fuzzy"]),
});
export const SearchResult = z.object({ q: z.string(), hits: z.array(SearchHit), tookMs: z.number() });
