import "server-only";
import { get } from "./api";

/** The online-pharmacy switch, read fresh on every request (an admin flip shows at once). */
export async function onlinePharmacy(): Promise<boolean> {
  return (await get<{ onlinePharmacy: boolean }>("/v1/public/features", { revalidate: 0 })).onlinePharmacy;
}

export interface LabTest {
  id: string;
  code: string;
  slug: string;
  categoryId: string;
  nameTe: string;
  nameEn: string;
  sampleTypeTe: string;
  sampleTypeEn: string;
  preparationTe: string | null;
  preparationEn: string | null;
  fastingHours: number | null;
  turnaroundHours: number;
  pricePaise: number;
  updatedAt: string;
}
export interface LabCategory {
  id: string;
  slug: string;
  nameTe: string;
  nameEn: string;
}
