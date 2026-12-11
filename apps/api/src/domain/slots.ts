/**
 * SlotService (pure): the slots a doctor offers on one Asia/Kolkata day.
 *   schedules (weekday windows, validity) - holiday - leave - booked, then cutoff / past / full.
 * India has no DST, so local time is a fixed UTC+05:30.
 */
export const IST_OFFSET_MINUTES = 330;

/** UTC instant of local midnight for a YYYY-MM-DD Asia/Kolkata date. */
export function istDayStartUtc(date: string): Date {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d) - IST_OFFSET_MINUTES * 60_000);
}

/** Asia/Kolkata calendar date (YYYY-MM-DD) of an instant. */
export function istDateOf(instant: Date): string {
  return new Date(instant.getTime() + IST_OFFSET_MINUTES * 60_000).toISOString().slice(0, 10);
}

/** 0 = Sunday ... 6 = Saturday, for a YYYY-MM-DD date. */
export function istWeekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export interface ScheduleWindow {
  id: string;
  departmentId: string;
  weekday: number;
  startMinute: number;
  endMinute: number;
  slotMinutes: number;
  maxTokens: number;
  room: string;
  validFrom?: string | null; // YYYY-MM-DD
  validTo?: string | null;
}

export interface LeaveSpan {
  startsAt: Date;
  endsAt: Date;
}

export interface BookingRules {
  /** No online booking closer than this to the slot start. */
  cutoffMinutes: number;
  /** How many days ahead booking is open (today = 0). */
  horizonDays: number;
}

export type SlotStatus = "available" | "booked" | "past" | "cutoff" | "full";

export interface GeneratedSlot {
  start: Date;
  end: Date;
  status: SlotStatus;
  room: string;
  departmentId: string;
  scheduleId: string;
}

export interface SlotDayResult {
  closedReason: "holiday" | "leave" | "no_schedule" | null;
  slots: GeneratedSlot[];
  bookedCount: number;
  maxTokens: number;
}

export function generateSlots(input: {
  date: string;
  schedules: ScheduleWindow[];
  leaves: LeaveSpan[];
  /** The day is a holiday on which OPD is closed (emergency only). */
  holiday: boolean;
  /** Start instants of active (not cancelled) appointments of this doctor that day. */
  booked: Date[];
  now: Date;
  rules: BookingRules;
}): SlotDayResult {
  const { date, now, rules } = input;
  if (input.holiday) return { closedReason: "holiday", slots: [], bookedCount: 0, maxTokens: 0 };

  const weekday = istWeekday(date);
  const windows = input.schedules
    .filter((s) => s.weekday === weekday && (!s.validFrom || s.validFrom <= date) && (!s.validTo || date <= s.validTo))
    .sort((a, b) => a.startMinute - b.startMinute);
  if (windows.length === 0) return { closedReason: "no_schedule", slots: [], bookedCount: 0, maxTokens: 0 };

  const dayStart = istDayStartUtc(date).getTime();
  const bookedSet = new Set(input.booked.map((b) => b.getTime()));
  const lastBookable = addDays(istDateOf(now), rules.horizonDays);
  const beyondHorizon = date > lastBookable;
  const slots: GeneratedSlot[] = [];
  let generated = 0;
  let maxTokens = 0;
  let bookedCount = 0;

  for (const w of windows) {
    maxTokens += w.maxTokens;
    const windowSlots: GeneratedSlot[] = [];
    for (let m = w.startMinute; m + w.slotMinutes <= w.endMinute; m += w.slotMinutes) {
      const start = new Date(dayStart + m * 60_000);
      const end = new Date(start.getTime() + w.slotMinutes * 60_000);
      generated++;
      // Leave removes the slot entirely (it is not offered at all).
      if (input.leaves.some((l) => start < l.endsAt && end > l.startsAt)) continue;
      windowSlots.push({ start, end, status: "available", room: w.room, departmentId: w.departmentId, scheduleId: w.id });
    }
    const bookedInWindow = windowSlots.filter((s) => bookedSet.has(s.start.getTime())).length;
    bookedCount += bookedInWindow;
    const windowFull = bookedInWindow >= w.maxTokens;
    for (const s of windowSlots) {
      const lead = s.start.getTime() - now.getTime();
      s.status = bookedSet.has(s.start.getTime())
        ? "booked"
        : lead <= 0
          ? "past"
          : lead < rules.cutoffMinutes * 60_000 || beyondHorizon
            ? "cutoff"
            : windowFull
              ? "full"
              : "available";
    }
    slots.push(...windowSlots);
  }

  if (generated > 0 && slots.length === 0) return { closedReason: "leave", slots: [], bookedCount: 0, maxTokens };
  return { closedReason: null, slots, bookedCount, maxTokens };
}
