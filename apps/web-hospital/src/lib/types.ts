/** Shapes of the public API responses the pages use (the API returns published rows only). */
export type Lt = { te: string; en: string };

export interface Media {
  url: string;
  altTe: string;
  altEn: string;
  width: number | null;
  height: number | null;
  focalX: number | null;
  focalY: number | null;
}

export interface DeptRef {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
  primary?: boolean;
}

export interface Department {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
  summaryTe: string;
  summaryEn: string;
  overviewTe: string | null;
  overviewEn: string | null;
  conditions: Lt[] | null;
  technology: Lt[] | null;
  categoryKey: string;
  opdPhone: string | null;
  heroMedia: Media | null;
  hodDoctorId: string | null;
  featured: boolean;
  updatedAt: string;
}

export interface Doctor {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
  designationTe: string;
  designationEn: string;
  gender: "male" | "female" | "other";
  qualificationsTe: string;
  qualificationsEn: string;
  registrationNo: string | null;
  registrationCouncilTe: string | null;
  registrationCouncilEn: string | null;
  experienceYears: number;
  languages: string[];
  aboutTe: string | null;
  aboutEn: string | null;
  expertise: Lt[] | null;
  procedures: Lt[] | null;
  education: (Lt & { year?: number })[] | null;
  consultationFeePaise: number;
  photoMedia: Media | null;
  featured: boolean;
  departments: DeptRef[];
  updatedAt: string;
}

export interface Schedule {
  weekday: number;
  startMinute: number;
  endMinute: number;
  room: string;
  floorTe: string;
  floorEn: string;
  departmentId: string;
}

export interface DoctorProfile extends Doctor {
  schedules: Schedule[];
  services: { id: string; slug: string; nameTe: string; nameEn: string }[];
  upcomingLeave: { startsAt: string; endsAt: string }[] | null;
}

export interface Service {
  id: string;
  slug: string;
  categoryId: string;
  departmentId: string;
  nameTe: string;
  nameEn: string;
  summaryTe: string;
  summaryEn: string;
  whoNeedsTe: string | null;
  whoNeedsEn: string | null;
  howDoneTe: string | null;
  howDoneEn: string | null;
  preparationTe: string | null;
  preparationEn: string | null;
  aftercareTe: string | null;
  aftercareEn: string | null;
  stayTe: string | null;
  stayEn: string | null;
  schemeCoverageTe: string | null;
  schemeCoverageEn: string | null;
  priceMinPaise: number | null;
  priceMaxPaise: number | null;
  procedureChips: Lt[] | null;
  heroMedia: Media | null;
  featured: boolean;
  updatedAt: string;
}

export interface Package {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
  purposeKey: string;
  summaryTe: string;
  summaryEn: string;
  whoForTe: string | null;
  whoForEn: string | null;
  stepsTe: string | null;
  stepsEn: string | null;
  pricePaise: number;
  mrpPaise: number | null;
  fastingHours: number | null;
  reportHours: number | null;
  heroMedia: Media | null;
  featured: boolean;
  updatedAt: string;
}

export interface OpdRow {
  doctor: { id: string; slug: string; nameTe: string; nameEn: string; designationTe: string; designationEn: string };
  department: { id: string; slug: string; nameTe: string; nameEn: string };
  startMinute: number;
  endMinute: number;
  room: string;
  floorTe: string;
  floorEn: string;
  onLeave: boolean;
}

export interface Faq {
  id: string;
  questionTe: string;
  questionEn: string;
  answerTe: string;
  answerEn: string;
  groupKey: string | null;
}

export interface Settings {
  "phones.emergency"?: unknown;
  "phones.reception"?: unknown;
  "phones.ambulance"?: unknown;
  "phones.whatsapp"?: unknown;
  "timings.opd"?: Lt;
  "timings.emergency"?: Lt;
  "timings.lab"?: Lt;
  address?: Lt;
  landmarks?: Lt[];
  "maps.url"?: string;
  figures?: { beds: number; doctors: number; departments: number; years: number };
}

export interface Camp {
  id: string;
  slug: string;
  titleTe: string;
  titleEn: string;
  startsAt: string;
  endsAt: string;
  venueTe: string;
  venueEn: string;
  townTe: string;
  townEn: string;
  media?: Media | null;
}

export interface Scheme {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
  kind: string;
  summaryTe: string;
  summaryEn: string;
  helpdeskPhone: string | null;
  logoMedia?: Media | null;
}

export interface Insurer {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
  logoMedia?: Media | null;
}

export interface Testimonial {
  id: string;
  nameTe?: string;
  nameEn?: string;
  quoteTe?: string;
  quoteEn?: string;
  townTe?: string;
  townEn?: string;
}

export const list = <T,>(r: { items: T[] }) => r.items;
