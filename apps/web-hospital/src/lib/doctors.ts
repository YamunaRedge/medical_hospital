import "server-only";
import { get } from "./api";
import { istWeekday } from "./format";
import type { Doctor, DoctorProfile, OpdRow } from "./types";

export const listDoctors = () => get<{ items: Doctor[] }>("/v1/public/doctors", { tags: ["doctors"] }).then((r) => r.items);
export const doctorProfile = (slug: string) => get<DoctorProfile>(`/v1/public/doctors/${slug}` as "/v1/public/doctors/{slug}", { tags: ["doctors"] });
export const opdToday = () => get<{ items: OpdRow[] }>("/v1/public/opd/today", { tags: ["doctors"] }).then((r) => r.items);

/** Each doctor's OPD weekdays (from the profile timetables; cached reads). */
export async function weekdaysByDoctor(doctors: Doctor[]): Promise<Map<string, Set<number>>> {
  const profiles = await Promise.all(doctors.map((d) => doctorProfile(d.slug).catch(() => null)));
  return new Map(profiles.filter((p): p is DoctorProfile => !!p).map((p) => [p.id, new Set(p.schedules.map((s) => s.weekday))]));
}

export interface DoctorFilters {
  q?: string;
  department?: string;
  gender?: string;
  language?: string;
  today?: string;
  weekday?: string;
  experience?: string;
  sort?: string;
}

/** Search by name, department, condition or symptom words; filters; sort (BUILD_PROMPT 5.2). */
export function filterDoctors(all: Doctor[], f: DoctorFilters, ctx: { todayIds: Set<string>; weekdays: Map<string, Set<number>> }): Doctor[] {
  const q = (f.q ?? "").trim().toLowerCase();
  let out = all.filter((d) => {
    if (q) {
      const hay = [d.nameEn, d.nameTe, d.designationEn, d.designationTe, ...d.departments.flatMap((x) => [x.nameEn, x.nameTe, x.slug]), ...(d.expertise ?? []).flatMap((e) => [e.en, e.te])].join(" ").toLowerCase();
      if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    if (f.department && !d.departments.some((x) => x.slug === f.department)) return false;
    if (f.gender && d.gender !== f.gender) return false;
    if (f.language && !d.languages.includes(f.language)) return false;
    if (f.today === "1" && !ctx.todayIds.has(d.id)) return false;
    if (f.weekday && f.weekday !== "" && !ctx.weekdays.get(d.id)?.has(Number(f.weekday))) return false;
    if (f.experience && d.experienceYears < Number(f.experience)) return false;
    return true;
  });
  if (f.sort === "experience") out = [...out].sort((a, b) => b.experienceYears - a.experienceYears);
  else if (f.sort === "name") out = [...out].sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  else if (f.sort === "fee") out = [...out].sort((a, b) => a.consultationFeePaise - b.consultationFeePaise);
  return out;
}

export const todayWeekday = istWeekday;
