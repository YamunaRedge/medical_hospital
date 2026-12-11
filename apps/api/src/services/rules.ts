/** Booking rules from settings (admin-editable), with safe defaults. */
import type { Deps } from "../deps.ts";

export interface BookingConfig {
  cutoffMinutes: number;
  horizonDays: number;
  cancelWindowMinutes: number;
  rescheduleWindowMinutes: number;
  maxActivePerPatient: number;
}

export const BOOKING_DEFAULTS: BookingConfig = { cutoffMinutes: 30, horizonDays: 30, cancelWindowMinutes: 120, rescheduleWindowMinutes: 120, maxActivePerPatient: 3 };

const KEYS: Record<keyof BookingConfig, string> = {
  cutoffMinutes: "booking.cutoff_minutes",
  horizonDays: "booking.horizon_days",
  cancelWindowMinutes: "booking.cancel_window_minutes",
  rescheduleWindowMinutes: "booking.reschedule_window_minutes",
  maxActivePerPatient: "booking.max_active_per_patient",
};

export async function bookingRules(deps: Deps): Promise<BookingConfig> {
  const rows = await deps.db.setting.findMany({ where: { key: { in: Object.values(KEYS) }, encrypted: false } });
  const out = { ...BOOKING_DEFAULTS };
  for (const [field, key] of Object.entries(KEYS) as [keyof BookingConfig, string][]) {
    const v = rows.find((r) => r.key === key)?.value;
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100_000) out[field] = v;
  }
  return out;
}
