/**
 * The content types the admin edits: which contract validates them, their defaults and the form
 * layout. Field keys are the API's (see packages/contracts/src/catalog.ts).
 */
import { BannerInput, DepartmentInput, DoctorInput, FaqInput, InsurerInput, PackageInput, SchemeInput, type PermissionKey } from "@nmh/contracts";
import type { ZodType } from "zod";
import type { Data, VersionedType } from "./catalog-api";
import type { FieldSpec } from "./fields";

export interface ContentType {
  type: VersionedType;
  /** Sidebar item key (nav.ts) and the section's address. */
  navKey: string;
  href: string;
  singular: string;
  plural: string;
  editPermission: PermissionKey;
  schema: ZodType<unknown>;
  defaults: Data;
  sections: { title: string; hint?: string; fields: FieldSpec[] }[];
  /** Other content lists the form picks from. */
  refSources: VersionedType[];
  /** Rules across fields that the contract alone cannot state (errors by field key). */
  check?: (d: Data) => Record<string, string>;
  /** A reason the item may not be published yet (shown instead of publishing). */
  publishBlock?: (d: Data) => string | null;
}

const LANGUAGES = [
  { value: "te", label: "Telugu" },
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "ta", label: "Tamil" },
  { value: "kn", label: "Kannada" },
  { value: "ur", label: "Urdu" },
  { value: "or", label: "Odia" },
];

export const DOCTORS: ContentType = {
  type: "doctors",
  navKey: "doctors",
  href: "/content/doctors",
  singular: "doctor",
  plural: "doctors",
  editPermission: "catalog.edit",
  schema: DoctorInput as unknown as ZodType<unknown>,
  defaults: {
    slug: "",
    nameTe: "",
    nameEn: "",
    gender: "unspecified",
    qualificationsTe: "",
    qualificationsEn: "",
    experienceYears: 0,
    languages: ["te", "en"],
    consultationFeePaise: 0,
    featured: false,
    sortOrder: 0,
    departmentIds: [],
    primaryDepartmentId: "",
  },
  refSources: ["departments"],
  // The API enforces this only at publish; checking it here stops a draft that can never be published.
  check: (d): Record<string, string> => {
    const ids = (d.departmentIds as string[] | null) ?? [];
    return d.primaryDepartmentId && !ids.includes(String(d.primaryDepartmentId)) ? { primaryDepartmentId: "Choose one of the doctor's departments" } : {};
  },
  // A fee of 0 would show as "₹0" on the website: never publish a made-up fee.
  publishBlock: (d) => (!d.consultationFeePaise ? "Set the consultation fee before publishing (someone with price permission can set it)." : null),
  sections: [
    {
      title: "Name and photo",
      fields: [
        { kind: "pair", base: "name", label: "Name", required: true, hint: "As patients should see it, with the title (for example Dr.)." },
        { kind: "slug", key: "slug", from: "nameEn", label: "Web address" },
        { kind: "image", key: "photoMediaId", label: "Profile photo", aspect: 4 / 5, category: "doctors", hint: "A clear, recent portrait. JPEG, PNG or WebP, up to 8 MB." },
        { kind: "pair", base: "designation", label: "Designation", hint: "For example Senior Consultant. Leave both empty if none." },
        { kind: "select", key: "gender", label: "Gender", options: [{ value: "unspecified", label: "Not shown" }, { value: "female", label: "Female" }, { value: "male", label: "Male" }, { value: "other", label: "Other" }] },
      ],
    },
    {
      title: "Departments",
      fields: [
        { kind: "refs", key: "departmentIds", label: "Departments the doctor works in", source: "departments", hint: "Choose up to 5." },
        { kind: "ref", key: "primaryDepartmentId", label: "Main department", source: "departments", within: "departmentIds", required: true, placeholder: "Choose one of the departments above" },
      ],
    },
    {
      title: "Qualifications and experience",
      fields: [
        { kind: "pair", base: "qualifications", label: "Qualifications", required: true, hint: "For example MBBS, MD (General Medicine)." },
        { kind: "number", key: "experienceYears", label: "Years of experience", min: 0, max: 70 },
        { kind: "text", key: "registrationNo", label: "Medical registration number", hint: "Shown on the profile. Leave empty if not confirmed." },
        { kind: "pair", base: "registrationCouncil", label: "Registration council" },
        { kind: "checks", key: "languages", label: "Languages spoken", options: LANGUAGES },
        { kind: "list", key: "education", label: "Education", itemLabel: "Degree", withYear: true },
      ],
    },
    {
      title: "About and expertise",
      fields: [
        { kind: "pair", base: "about", label: "About", multiline: true, rows: 6 },
        { kind: "list", key: "expertise", label: "Areas of expertise", itemLabel: "Area" },
        { kind: "list", key: "procedures", label: "Procedures performed", itemLabel: "Procedure" },
      ],
    },
    {
      title: "Fee and listing",
      fields: [
        { kind: "money", key: "consultationFeePaise", label: "Consultation fee", hint: "In rupees, as shown on the profile and the booking page." },
        { kind: "bool", key: "featured", label: "Feature on the home page" },
        { kind: "number", key: "sortOrder", label: "Order in lists", min: 0, max: 100000, hint: "Smaller numbers come first." },
      ],
    },
  ],
};

export const DEPARTMENTS: ContentType = {
  type: "departments",
  navKey: "departments",
  href: "/content/departments",
  singular: "department",
  plural: "departments",
  editPermission: "catalog.edit",
  schema: DepartmentInput as unknown as ZodType<unknown>,
  defaults: { slug: "", nameTe: "", nameEn: "", summaryTe: "", summaryEn: "", categoryKey: "medical", featured: false, sortOrder: 0 },
  refSources: ["doctors"],
  sections: [
    {
      title: "Name and summary",
      fields: [
        { kind: "pair", base: "name", label: "Name", required: true },
        { kind: "slug", key: "slug", from: "nameEn", label: "Web address" },
        { kind: "pair", base: "summary", label: "Short summary", required: true, multiline: true, rows: 3, hint: "One or two sentences for lists and search (up to 600 characters)." },
        {
          kind: "select",
          key: "categoryKey",
          label: "Group",
          options: [
            { value: "medical", label: "Medical" },
            { value: "surgical", label: "Surgical" },
            { value: "diagnostic", label: "Diagnostic" },
            { value: "emergency", label: "Emergency" },
            { value: "support", label: "Support" },
          ],
        },
      ],
    },
    {
      title: "Page",
      fields: [
        { kind: "image", key: "heroMediaId", label: "Top photo", aspect: 16 / 9, category: "departments", hint: "A real photo of the department. JPEG, PNG or WebP, up to 8 MB." },
        { kind: "pair", base: "overview", label: "Overview", multiline: true, rows: 7 },
        { kind: "list", key: "conditions", label: "Conditions treated", itemLabel: "Condition" },
        { kind: "list", key: "technology", label: "Equipment and technology", itemLabel: "Item" },
      ],
    },
    {
      title: "Contact and head",
      fields: [
        { kind: "ref", key: "hodDoctorId", label: "Head of department", source: "doctors", placeholder: "None" },
        { kind: "text", key: "opdPhone", label: "OPD phone", inputMode: "tel", hint: "Leave empty to show the hospital's main number." },
      ],
    },
    {
      title: "Listing",
      fields: [
        { kind: "bool", key: "featured", label: "Feature on the home page", hint: "A featured department with a head of department also appears in the home page's Heads of Department carousel." },
        { kind: "number", key: "sortOrder", label: "Order in lists", min: 0, max: 100000, hint: "Smaller numbers come first." },
      ],
    },
  ],
};

const listing = (what: string): FieldSpec[] => [
  { kind: "bool", key: "featured", label: "Feature on the home page", hint: `Featured ${what} are shown on the home page.` },
  { kind: "number", key: "sortOrder", label: "Order in lists", min: 0, max: 100000, hint: "Smaller numbers come first." },
];
const order: FieldSpec = { kind: "number", key: "sortOrder", label: "Order in lists", min: 0, max: 100000, hint: "Smaller numbers come first." };

/** Package purposes the website has Telugu and English names for (packages/ui/messages: packages.purposes). */
export const PACKAGE_PURPOSES = [
  { value: "general_health", label: "General health" },
  { value: "diabetes", label: "Diabetes" },
  { value: "heart", label: "Heart" },
  { value: "women", label: "Women" },
  { value: "senior", label: "Seniors" },
  { value: "thyroid", label: "Thyroid" },
  { value: "kidney", label: "Kidney" },
  { value: "liver", label: "Liver" },
  { value: "fever", label: "Fever" },
  { value: "premarital", label: "Pre-marital" },
  { value: "pregnancy", label: "Pregnancy" },
  { value: "child", label: "Children" },
  { value: "executive", label: "Executive" },
  { value: "bone", label: "Bones" },
  { value: "vitamins", label: "Vitamins" },
  { value: "arthritis", label: "Arthritis" },
  { value: "preop", label: "Before surgery" },
];

export const PACKAGES: ContentType = {
  type: "packages",
  navKey: "packages",
  href: "/content/packages",
  singular: "package",
  plural: "packages",
  editPermission: "catalog.edit",
  schema: PackageInput as unknown as ZodType<unknown>,
  defaults: { slug: "", nameTe: "", nameEn: "", purposeKey: "general_health", summaryTe: "", summaryEn: "", pricePaise: 0, mrpPaise: null, featured: false, sortOrder: 0, items: [], departmentIds: [] },
  refSources: ["lab-tests", "departments"],
  publishBlock: (d) => (!d.pricePaise ? "Set the package price before publishing (someone with price permission can set it)." : null),
  sections: [
    {
      title: "Name and summary",
      fields: [
        { kind: "pair", base: "name", label: "Name", required: true },
        { kind: "slug", key: "slug", from: "nameEn", label: "Web address" },
        { kind: "select", key: "purposeKey", label: "For", options: PACKAGE_PURPOSES, hint: "The filter the package appears under on the website." },
        { kind: "pair", base: "summary", label: "Short summary", required: true, multiline: true, rows: 3 },
        { kind: "image", key: "heroMediaId", label: "Photo", aspect: 16 / 9, category: "packages" },
      ],
    },
    {
      title: "Tests in the package",
      fields: [{ kind: "items", key: "items", label: "Tests", hint: "Each test has a group name patients understand (for example Blood sugar), and can be linked to a lab test." }],
    },
    {
      title: "Details",
      fields: [
        { kind: "pair", base: "whoFor", label: "Who it is for", multiline: true, rows: 3 },
        { kind: "pair", base: "steps", label: "How it works", multiline: true, rows: 4 },
        { kind: "number", key: "fastingHours", label: "Fasting before the test (hours)", min: 0, max: 48, optional: true, hint: "Leave empty if no fasting is needed." },
        { kind: "number", key: "reportHours", label: "Report ready in (hours)", min: 0, max: 720, optional: true },
        { kind: "refs", key: "departmentIds", label: "Related departments", source: "departments" },
      ],
    },
    {
      title: "Price and listing",
      fields: [
        { kind: "money", key: "pricePaise", label: "Price", hint: "In rupees, as shown on the website." },
        { kind: "money", key: "mrpPaise", label: "Price before discount (optional)", optional: true, hint: "Shown struck through. Leave empty for none." },
        ...listing("packages"),
      ],
    },
  ],
};

/** FAQ topics the website names (packages/ui/messages: faqs.groups); tested to match. */
export const FAQ_TOPICS = ["general", "booking", "billing", "reports", "schemes", "visiting"];

export const FAQS: ContentType = {
  type: "faqs",
  navKey: "faqs",
  href: "/content/faqs",
  singular: "question",
  plural: "questions",
  editPermission: "content.edit",
  schema: FaqInput as unknown as ZodType<unknown>,
  defaults: { scope: "general", groupKey: "general", questionTe: "", questionEn: "", answerTe: "", answerEn: "", sortOrder: 0 },
  refSources: ["departments"],
  check: (d): Record<string, string> => {
    if (d.scope === "department") return d.departmentId ? {} : { departmentId: "Choose the department" };
    // The FAQs page groups questions by these topics (it has Telugu and English names only for them).
    return FAQ_TOPICS.includes(String(d.groupKey)) ? {} : { groupKey: "Choose one of the topics" };
  },
  sections: [
    {
      title: "Question and answer",
      fields: [
        { kind: "pair", base: "question", label: "Question", required: true },
        { kind: "pair", base: "answer", label: "Answer", required: true, multiline: true, rows: 6 },
      ],
    },
    {
      title: "Where it appears",
      fields: [
        { kind: "select", key: "scope", label: "Shown on", options: [{ value: "general", label: "The FAQs page" }, { value: "department", label: "A department's page" }] },
        { kind: "select", key: "groupKey", label: "Topic", options: FAQ_TOPICS.map((t) => ({ value: t, label: t[0]!.toUpperCase() + t.slice(1) })), hint: "Used on the FAQs page. A question shown on a department's page appears there whatever its topic." },
        { kind: "ref", key: "departmentId", label: "Department", source: "departments", hint: "Only for questions shown on a department's page." },
        order,
      ],
    },
  ],
};

export const POSTERS: ContentType = {
  type: "banners",
  navKey: "banners",
  href: "/content/banners",
  singular: "poster",
  plural: "posters",
  editPermission: "content.edit",
  schema: BannerInput as unknown as ZodType<unknown>,
  // The website shows banners with this placement as its pop-up posters (apps/web-hospital/src/config/poster-popup.ts).
  defaults: { placement: "popup.poster", titleTe: "", titleEn: "", sortOrder: 0, carouselIntervalMs: 5000, carouselTransitionMs: 1400, carouselAutoplay: true, carouselArrows: false, carouselIndicators: false },
  refSources: [],
  check: (d): Record<string, string> => {
    const e: Record<string, string> = {};
    if (d.startsAt && d.endsAt && String(d.startsAt) >= String(d.endsAt)) e.endsAt = "The end must be after the start";
    const href = typeof d.ctaHref === "string" ? d.ctaHref : "";
    // The website's pop-up opens its own pages and booking only (poster-host.tsx), never other sites.
    if (href.startsWith("https://")) e.ctaHref = "The poster can open only pages of this website (an address starting with /)";
    else if (/^\/(te|en)(\/|$)/.test(href)) e.ctaHref = "Leave out /te or /en: the website adds the visitor's language";
    const labels = [d.ctaLabelTe, d.ctaLabelEn].filter(Boolean).length;
    if (href && labels < 2) e[d.ctaLabelTe ? "ctaLabelEn" : "ctaLabelTe"] = "A button needs its text in Telugu and English";
    if (!href && labels) e.ctaHref = "Choose what the button does, or clear the button text";
    return e;
  },
  publishBlock: (d) => (!d.mediaId ? "Upload a picture before publishing this banner." : null),
  sections: [
    {
      title: "Poster",
      hint: "Posters pop up on the website now and then (never on booking, payment, report or emergency pages).",
      fields: [
        { kind: "select", key: "placement", label: "Display placement", options: [{ value: "mainbar", label: "Hospital homepage mainbar" }, { value: "popup.poster", label: "Hospital homepage popup poster" }, { value: "homepage", label: "Homepage (other position)" }, { value: "departments", label: "Departments" }, { value: "doctors", label: "Doctors" }, { value: "services", label: "Services" }, { value: "gallery", label: "Gallery" }], hint: "The Hospital Website only. Mainbar and popup are kept independent." },
        { kind: "pair", base: "title", label: "Title" },
        { kind: "pair", base: "body", label: "Text", multiline: true, rows: 3 },
        { kind: "image", key: "mediaId", label: "Picture", aspect: 4 / 3, category: "posters" },
      ],
    },
    {
      title: "Button",
      fields: [
        { kind: "cta", key: "ctaHref", label: "What the button does" },
        { kind: "pair", base: "ctaLabel", label: "Button text", hint: "For example Book a test. Leave both empty for no button." },
      ],
    },
    {
      title: "When",
      fields: [
        { kind: "datetime", key: "startsAt", label: "Show from" },
        { kind: "datetime", key: "endsAt", label: "Show until" },
        order,
      ],
    },
    {
      title: "Carousel",
      hint: "Applied to the selected placement. One image stays static.",
      fields: [
        { kind: "number", key: "carouselIntervalMs", label: "Slide interval (milliseconds)", min: 1000, max: 60000, optional: true, hint: "For example 3000 for 3 seconds." },
        { kind: "number", key: "carouselTransitionMs", label: "Transition duration (milliseconds)", min: 0, max: 5000, optional: true, hint: "For example 800." },
        { kind: "bool", key: "carouselAutoplay", label: "Automatic carousel", hint: "Turn off to keep published images static." },
        { kind: "bool", key: "carouselArrows", label: "Show navigation arrows" },
        { kind: "bool", key: "carouselIndicators", label: "Show slide indicators" },
      ],
    },
  ],
};

export const SCHEMES: ContentType = {
  type: "schemes",
  navKey: "insurance",
  href: "/content/insurance/schemes",
  singular: "scheme",
  plural: "schemes",
  editPermission: "catalog.edit",
  schema: SchemeInput as unknown as ZodType<unknown>,
  defaults: { slug: "", kind: "government", nameTe: "", nameEn: "", summaryTe: "", summaryEn: "", sortOrder: 0 },
  refSources: [],
  sections: [
    {
      title: "Scheme",
      fields: [
        { kind: "pair", base: "name", label: "Name", required: true },
        { kind: "slug", key: "slug", from: "nameEn", label: "Web address" },
        { kind: "select", key: "kind", label: "Type", options: [{ value: "government", label: "Government scheme" }, { value: "employer", label: "Employer scheme" }, { value: "insurance", label: "Insurance" }] },
        { kind: "pair", base: "summary", label: "Short summary", required: true, multiline: true, rows: 3 },
        { kind: "image", key: "logoMediaId", label: "Logo", aspect: 3 / 2, category: "logos" },
      ],
    },
    {
      title: "Who can use it",
      fields: [
        { kind: "pair", base: "eligibility", label: "Who is eligible", multiline: true, rows: 4 },
        { kind: "pair", base: "documents", label: "Documents to bring", multiline: true, rows: 4 },
        { kind: "text", key: "helpdeskPhone", label: "Help desk phone", inputMode: "tel" },
        order,
      ],
    },
  ],
};

export const INSURERS: ContentType = {
  type: "insurers",
  navKey: "insurance",
  href: "/content/insurance/insurers",
  singular: "insurer",
  plural: "insurers",
  editPermission: "catalog.edit",
  schema: InsurerInput as unknown as ZodType<unknown>,
  defaults: { slug: "", nameTe: "", nameEn: "", cashless: false, sortOrder: 0 },
  refSources: [],
  sections: [
    {
      title: "Insurer",
      fields: [
        { kind: "pair", base: "name", label: "Name", required: true },
        { kind: "slug", key: "slug", from: "nameEn", label: "Web address" },
        { kind: "text", key: "tpaName", label: "TPA (third-party administrator)", hint: "Leave empty if none." },
        { kind: "bool", key: "cashless", label: "Cashless treatment accepted" },
        { kind: "image", key: "logoMediaId", label: "Logo", aspect: 3 / 2, category: "logos" },
        order,
      ],
    },
  ],
};

export const CONTENT_TYPES = { doctors: DOCTORS, departments: DEPARTMENTS, packages: PACKAGES, faqs: FAQS, banners: POSTERS, schemes: SCHEMES, insurers: INSURERS } as const;
export type ContentKind = keyof typeof CONTENT_TYPES;
