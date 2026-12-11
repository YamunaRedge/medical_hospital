/** Pharmacy store medicine (public catalogue row) and its display name; shared by server and client. */
export interface Medicine {
  id: string;
  slug: string;
  genericName: string;
  brandName: string;
  brandNameTe: string;
  strength: string;
  form: string;
  packSize: string | null;
  rxRequired: boolean;
  mrpPaise: number;
  inStock: boolean;
}

/** Medicine forms (the API's MedicineForm enum): the Pharmacy store's categories. */
export const MEDICINE_FORMS = ["tablet", "capsule", "syrup", "suspension", "injection", "ointment", "cream", "gel", "drops", "inhaler", "powder", "sachet", "solution", "device", "other"] as const;

/** Medicine name in the reader's language: the Telugu store name, or brand + strength. */
export const medName = (m: Medicine, locale: string) => (locale === "en" ? `${m.brandName} ${m.strength}` : m.brandNameTe || `${m.brandName} ${m.strength}`);
