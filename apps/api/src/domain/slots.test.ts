import { describe, expect, it } from "vitest";
import { addDays, generateSlots, istDateOf, istDayStartUtc, istWeekday, type ScheduleWindow } from "./slots.ts";

// 2026-12-07 is a Monday (weekday 1).
const DATE = "2026-12-07";
const at = (hhmm: string, date = DATE) => {
  const [h, m] = hhmm.split(":").map(Number) as [number, number];
  return new Date(istDayStartUtc(date).getTime() + (h * 60 + m) * 60_000);
};
const monday9to10: ScheduleWindow = { id: "s1", departmentId: "d1", weekday: 1, startMinute: 9 * 60, endMinute: 10 * 60, slotMinutes: 10, maxTokens: 40, room: "OPD-3" };
const rules = { cutoffMinutes: 30, horizonDays: 30 };
const earlyMorning = at("06:00");
const base = { date: DATE, schedules: [monday9to10], leaves: [], holiday: false, booked: [] as Date[], now: earlyMorning, rules };

describe("IST date helpers", () => {
  it("local midnight is 18:30 UTC the day before; weekday and date round-trip", () => {
    expect(istDayStartUtc(DATE).toISOString()).toBe("2026-12-06T18:30:00.000Z");
    expect(istWeekday(DATE)).toBe(1);
    expect(istDateOf(new Date("2026-12-06T18:29:59Z"))).toBe("2026-12-06");
    expect(istDateOf(new Date("2026-12-06T18:30:00Z"))).toBe("2026-12-07");
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("SlotService", () => {
  it("normal day: 9:00-10:00 in 10-minute slots = 6 available slots with IST times", () => {
    const r = generateSlots(base);
    expect(r.closedReason).toBeNull();
    expect(r.slots.map((s) => s.status)).toEqual(Array(6).fill("available"));
    expect(r.slots[0]!.start.toISOString()).toBe("2026-12-07T03:30:00.000Z"); // 09:00 IST
    expect(r.slots[5]!.end.toISOString()).toBe("2026-12-07T04:30:00.000Z"); // 10:00 IST
    expect(r.slots[0]).toMatchObject({ room: "OPD-3", departmentId: "d1" });
  });

  it("no window on that weekday, or outside the schedule's validity: no_schedule", () => {
    expect(generateSlots({ ...base, date: "2026-12-08" }).closedReason).toBe("no_schedule"); // Tuesday
    expect(generateSlots({ ...base, schedules: [{ ...monday9to10, validTo: "2026-12-01" }] }).closedReason).toBe("no_schedule");
    expect(generateSlots({ ...base, schedules: [{ ...monday9to10, validFrom: "2026-12-07", validTo: "2026-12-07" }] }).slots).toHaveLength(6);
  });

  it("doctor on leave all day: closed with reason leave", () => {
    const r = generateSlots({ ...base, leaves: [{ startsAt: at("00:00"), endsAt: at("23:59") }] });
    expect(r).toMatchObject({ closedReason: "leave", slots: [] });
  });

  it("partial leave removes only the overlapping slots", () => {
    const r = generateSlots({ ...base, leaves: [{ startsAt: at("09:15"), endsAt: at("09:35") }] });
    // 09:10-09:20, 09:20-09:30, 09:30-09:40 overlap the leave
    expect(r.slots.map((s) => istTime(s.start))).toEqual(["09:00", "09:40", "09:50"]);
  });

  it("fully booked slot shows booked; the others stay available", () => {
    const r = generateSlots({ ...base, booked: [at("09:20")] });
    expect(r.slots.map((s) => s.status)).toEqual(["available", "available", "booked", "available", "available", "available"]);
    expect(r.bookedCount).toBe(1);
  });

  it("max tokens reached: remaining free slots become full", () => {
    const r = generateSlots({ ...base, schedules: [{ ...monday9to10, maxTokens: 2 }], booked: [at("09:00"), at("09:10")] });
    expect(r.slots.map((s) => s.status)).toEqual(["booked", "booked", "full", "full", "full", "full"]);
  });

  it("cutoff: slots starting within 30 minutes are not bookable; started ones are past", () => {
    const r = generateSlots({ ...base, now: at("09:05") });
    // 09:00 started -> past; 09:10, 09:20, 09:30 within 30 min -> cutoff; 09:40, 09:50 available
    expect(r.slots.map((s) => s.status)).toEqual(["past", "cutoff", "cutoff", "cutoff", "available", "available"]);
  });

  it("holiday: closed with reason holiday", () => {
    expect(generateSlots({ ...base, holiday: true })).toMatchObject({ closedReason: "holiday", slots: [] });
  });

  it("beyond the booking horizon: shown but not bookable", () => {
    const r = generateSlots({ ...base, now: new Date(istDayStartUtc("2026-11-01").getTime() + 3600_000), rules: { ...rules, horizonDays: 30 } });
    expect(r.slots.every((s) => s.status === "cutoff")).toBe(true);
    const inside = generateSlots({ ...base, now: new Date(istDayStartUtc("2026-11-10").getTime()), rules: { ...rules, horizonDays: 30 } });
    expect(inside.slots.every((s) => s.status === "available")).toBe(true);
  });

  it("two windows in a day; a trailing partial slot is not offered", () => {
    const r = generateSlots({
      ...base,
      schedules: [monday9to10, { ...monday9to10, id: "s2", startMinute: 17 * 60, endMinute: 17 * 60 + 25 }],
    });
    expect(r.slots).toHaveLength(8); // 6 + 2 (17:00, 17:10; 17:20-17:30 would run past 17:25)
    expect(r.maxTokens).toBe(80);
  });
});

function istTime(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(11, 16);
}
