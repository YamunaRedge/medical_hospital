export interface Job {
  id: string;
  slug: string;
  titleTe: string;
  titleEn: string;
  departmentTe: string;
  departmentEn: string;
  descriptionTe: string;
  descriptionEn: string;
  requirementsTe: string | null;
  requirementsEn: string | null;
  locationTe: string;
  locationEn: string;
  employmentType: "full_time" | "part_time" | "contract" | "internship";
  openings: number;
  closesAt: string | null;
  open?: boolean;
}

export interface CampRow {
  id: string;
  slug: string;
  titleTe: string;
  titleEn: string;
  descriptionTe: string;
  descriptionEn: string;
  venueTe: string;
  venueEn: string;
  townTe: string;
  townEn: string;
  startsAt: string;
  endsAt: string;
  capacity: number | null;
  registered?: number;
  full?: boolean;
  ended?: boolean;
}
