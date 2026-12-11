"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Activity, Baby, Bone, Brain, Ear, Eye, Flower2, Hand, HeartPulse, Loader2, Thermometer, Wind, Droplets } from "lucide-react";
import { openBooking } from "@nmh/ui/shell/types";
import { Photo } from "@/components/sections";
import { span, tx } from "@/lib/format";
import type { DoctorProfile } from "@/lib/types";

/** Problem -> department (slug). A way in for visitors who do not know department names. */
const PROBLEMS = [
  { key: "heart", dept: "cardiology", icon: HeartPulse },
  { key: "bones", dept: "orthopaedics", icon: Bone },
  { key: "child", dept: "paediatrics", icon: Baby },
  { key: "women", dept: "obstetrics-gynaecology", icon: Flower2 },
  { key: "eyes", dept: "ophthalmology", icon: Eye },
  { key: "ent", dept: "ent", icon: Ear },
  { key: "brain", dept: "neurology", icon: Brain },
  { key: "stomach", dept: "gastroenterology", icon: Activity },
  { key: "kidney", dept: "nephrology", icon: Droplets },
  { key: "skin", dept: "dermatology", icon: Hand },
  { key: "breath", dept: "pulmonology", icon: Wind },
  { key: "fever", dept: "general-medicine", icon: Thermometer },
] as const;

type Labels = {
  step1: string;
  step2: string;
  step3: string;
  problems: Record<(typeof PROBLEMS)[number]["key"], string>;
  today: string;
  tomorrow: string;
  weekdays: string[];
  pickFirst: string;
  loading: string;
  none: string;
  room: string;
  book: string;
  error: string;
};

const ist = (offsetDays: number) => {
  const d = new Date(Date.now() + 5.5 * 3600_000 + offsetDays * 86_400_000);
  return { date: d.toISOString().slice(0, 10), weekday: d.getUTCDay() };
};
const get = async <T,>(path: string): Promise<T> => {
  const r = await fetch(path, { headers: { "x-nmh-portal": "web_hospital" } });
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()) as T;
};

/**
 * "Find a doctor in 3 taps": 1) what is the problem, 2) which day (Today is pre-selected),
 * 3) the doctors of that department with OPD that day, each with a Book button.
 */
export function DoctorFinder({ locale, labels }: { locale: string; labels: Labels }) {
  const [problem, setProblem] = useState<(typeof PROBLEMS)[number] | null>(null);
  const [dayIx, setDayIx] = useState(0);
  const [data, setData] = useState<{ deptId: string; doctors: DoctorProfile[] } | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const days = useMemo(() => Array.from({ length: 7 }, (_, o) => ({ ...ist(o), o })), []);

  useEffect(() => {
    if (!problem) return;
    let live = true;
    setState("loading");
    setData(null);
    (async () => {
      const dept = await get<{ id: string; doctors: { slug: string }[] }>(`/v1/public/departments/${problem.dept}`);
      const doctors = await Promise.all(dept.doctors.map((d) => get<DoctorProfile>(`/v1/public/doctors/${d.slug}`).catch(() => null)));
      if (live) {
        setData({ deptId: dept.id, doctors: doctors.filter((d): d is DoctorProfile => !!d) });
        setState("idle");
      }
    })().catch(() => live && setState("error"));
    return () => {
      live = false;
    };
  }, [problem]);

  const day = days[dayIx]!;
  const rows = (data?.doctors ?? [])
    .map((d) => {
      const s = d.schedules.find((x) => x.weekday === day.weekday && x.departmentId === data!.deptId);
      const away = (d.upcomingLeave ?? []).some((l) => day.date >= l.startsAt.slice(0, 10) && day.date <= l.endsAt.slice(0, 10));
      return s && !away ? { d, s } : null;
    })
    .filter((x): x is NonNullable<typeof x> => !!x)
    .sort((a, b) => a.s.startMinute - b.s.startMinute);

  const step = (n: number, text: string, on: boolean) => (
    <p className="flex items-center gap-3 text-small font-semibold uppercase tracking-wide text-muted-foreground">
      <span className={`flex size-7 items-center justify-center rounded-full text-small ${on ? "bg-navy text-white" : "bg-soft text-muted-foreground"}`}>{n}</span>
      {text}
    </p>
  );

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10" data-testid="doctor-finder">
      <div className="min-w-0 space-y-6">
        <div>
          {step(1, labels.step1, true)}
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={labels.step1}>
            {PROBLEMS.map((p) => {
              const on = problem?.key === p.key;
              const Icon = p.icon;
              return (
                <button key={p.key} type="button" role="radio" aria-checked={on} onClick={() => setProblem(p)} data-problem={p.key} className={`inline-flex h-11 items-center gap-2 rounded-full px-4 text-small font-semibold transition-all duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${on ? "scale-[1.03] bg-navy text-white shadow-md" : "bg-soft text-navy hover:bg-navy/10"}`}>
                  <Icon className="size-4 shrink-0" aria-hidden />
                  {labels.problems[p.key]}
                </button>
              );
            })}
          </div>
        </div>
        <div>
          {step(2, labels.step2, !!problem)}
          <div className="mt-3 flex flex-wrap gap-2" role="radiogroup" aria-label={labels.step2}>
            {days.map((d, i) => (
              <button key={d.date} type="button" role="radio" aria-checked={i === dayIx} onClick={() => setDayIx(i)} data-day={i} className={`inline-flex h-10 min-w-14 items-center justify-center rounded-full px-4 text-small font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${i === dayIx ? "bg-navy text-white" : "bg-white text-navy ring-1 ring-line hover:bg-soft"}`}>
                {d.o === 0 ? labels.today : d.o === 1 ? labels.tomorrow : labels.weekdays[d.weekday]}
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="min-w-0 lg:border-l lg:border-line lg:pl-10">
        {step(3, labels.step3, !!problem)}
        <div className="mt-3 min-h-24 border-t border-line lg:border-t-0" aria-live="polite" data-testid="finder-results">
          {!problem ? (
            <p className="py-6 text-body text-muted-foreground">{labels.pickFirst}</p>
          ) : state === "loading" ? (
            <p className="flex items-center gap-2 py-6 text-body text-muted-foreground">
              <Loader2 className="size-5 animate-spin" aria-hidden />
              {labels.loading}
            </p>
          ) : state === "error" ? (
            <p className="py-6 text-body text-red">{labels.error}</p>
          ) : rows.length === 0 ? (
            <p className="py-6 text-body text-muted-foreground">{labels.none}</p>
          ) : (
            <ul className="divide-y divide-line">
              {rows.map(({ d, s }, k) => (
                <li key={d.id} className="grid animate-[reveal_400ms_ease-out_both] grid-cols-[56px_minmax(0,1fr)_auto] items-center gap-4 py-3" style={{ animationDelay: `${k * 60}ms` }} data-row>
                  <Photo media={d.photoMedia} locale={locale} sizes="56px" className="size-14 rounded-full bg-soft" />
                  <div className="min-w-0">
                    <Link prefetch={false} href={`/${locale}/doctors/${d.slug}`} className="block truncate text-body font-semibold text-ink hover:text-navy hover:underline">
                      {tx(d, "name", locale)}
                    </Link>
                    <p className="truncate text-small text-muted-foreground">
                      {span(s.startMinute, s.endMinute, locale)} · {labels.room}: {s.room}
                    </p>
                  </div>
                  <button type="button" onClick={() => openBooking({ doctorId: d.id, departmentId: data!.deptId })} className="inline-flex h-11 items-center justify-center rounded-base bg-red px-4 text-small font-semibold text-white hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red">
                    {labels.book}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
