export interface PublicDepartment {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
  summaryTe: string;
  summaryEn: string;
  overviewTe: string | null;
  overviewEn: string | null;
  conditions: unknown;
  technology: unknown;
  categoryKey: string;
  iconKey: string | null;
  opdPhone: string | null;
  heroMedia: unknown;
  hodDoctorId: string | null;
  featured: boolean;
  sortOrder: number;
  publishedAt: string | null;
  updatedAt: string;
}

export interface PublicDoctor {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
  designationTe: string | null;
  designationEn: string | null;
  gender: string;
  qualificationsTe: string;
  qualificationsEn: string;
  registrationNo: string | null;
  registrationCouncilTe: string | null;
  registrationCouncilEn: string | null;
  experienceYears: number;
  languages: string[];
  aboutTe: string | null;
  aboutEn: string | null;
  expertise: unknown;
  procedures: unknown;
  education: unknown;
  consultationFeePaise: number;
  photoMedia: unknown;
  featured: boolean;
  sortOrder: number;
  publishedAt: string | null;
  updatedAt: string;
  departments: Array<{ id: string; slug: string; nameTe: string; nameEn: string; primary: boolean }>;
}

export interface PublicServiceCategory {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
  iconKey: string | null;
  sortOrder: number;
}

export interface PublicService {
  id: string;
  slug: string;
  categoryId: string;
  departmentId: string | null;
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
  procedureChips: unknown;
  heroMedia: unknown;
  featured: boolean;
  sortOrder: number;
  publishedAt: string | null;
  updatedAt: string;
}
