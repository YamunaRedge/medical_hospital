import type { Locale } from "@/i18n/routing";

/** Picks the te/en column of a row: tx(row, "name", locale) reads row.nameTe or row.nameEn. */
export function tx<T extends object>(row: T, field: string, locale: Locale | string): string {
  const r = row as Record<string, unknown>;
  const v = r[`${field}${locale === "en" ? "En" : "Te"}`] ?? r[`${field}En`];
  return typeof v === "string" ? v : "";
}

/** A {te, en} value. */
export const lt = (v: { te: string; en: string } | null | undefined, locale: string) => (v ? (locale === "en" ? v.en : v.te) : "");

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
export const rupees = (paise: number | null | undefined) => (paise === null || paise === undefined ? "" : `₹${inr.format(Math.round(paise / 100))}`);

/** 540 -> "9:00 am" (en) / "ఉదయం 9:00" (te). */
export function clock(minute: number, locale: string): string {
  const h = Math.floor(minute / 60);
  const m = String(minute % 60).padStart(2, "0");
  const h12 = ((h + 11) % 12) + 1;
  if (locale === "en") return `${h12}:${m} ${h < 12 ? "am" : "pm"}`;
  const part = h < 12 ? "ఉదయం" : h < 16 ? "మధ్యాహ్నం" : h < 19 ? "సాయంత్రం" : "రాత్రి";
  return `${part} ${h12}:${m}`;
}

export const span = (a: number, b: number, locale: string) => `${clock(a, locale)} - ${clock(b, locale)}`;

/** "5 Nov 2026" in the reader's language (IST). */
export function day(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
}

export function stamp(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-IN" : "te-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** Today's weekday in Asia/Kolkata (0 = Sunday). */
export const istWeekday = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600_000).getUTCDay();
export const istToday = (now = new Date()) => new Date(now.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10);

/** Blood group enum value -> label: "A_POS" -> "A+", "AB_NEG" -> "AB-". */
export const groupLabel = (g: string) => g.replace(/_POS$/, "+").replace(/_NEG$/, "-");

// A missing number gives an empty tel: link, never a silent fallback to another service (e.g. 108).
export const tel = (phone: string | undefined) => `tel:${(phone ?? "").replace(/\(.*\)/, "").replace(/[^\d+]/g, "")}`;
export const wa = (num: string | undefined, text = "") => `https://wa.me/${(num ?? "").replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
