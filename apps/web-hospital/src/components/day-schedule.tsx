"use client";

import Link from "next/link";
import { useState } from "react";
import { Clock, DoorOpen } from "lucide-react";

export type DayRow = { id: string; name: string; href: string; time: string | null; room: string | null; available: boolean };
export type Day = { key: string; label: string; full: string; rows: DayRow[] };

/**
 * Phones only (the desktop keeps the weekly timetable): pick a day from wrapping pill chips
 * (Today pre-selected, no sideways scrolling), then a plain list of that day's doctors.
 */
export function DaySchedule({ days, labels }: { days: Day[]; labels: { pick: string; available: string; notToday: string; notThisDay: string; room: string } }) {
  const [sel, setSel] = useState(0);
  const day = days[sel]!;
  const rows = [...day.rows].sort((a, b) => Number(b.available) - Number(a.available));
  return (
    <div className="md:hidden" data-testid="day-schedule">
      <div role="radiogroup" aria-label={labels.pick} className="flex flex-wrap gap-2">
        {days.map((d, i) => (
          <button
            key={d.key}
            type="button"
            role="radio"
            aria-checked={i === sel}
            aria-label={d.full}
            onClick={() => setSel(i)}
            className={`inline-flex h-11 min-w-14 items-center justify-center rounded-full px-4 text-small font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy ${i === sel ? "bg-navy text-white" : "bg-white text-navy ring-1 ring-line"}`}
            data-day={d.key}
          >
            {d.label}
          </button>
        ))}
      </div>
      <ul className="mt-5 divide-y divide-line border-y border-line" aria-live="polite" data-testid="day-rows" data-selected={day.key}>
        {rows.map((r) => (
          <li key={r.id} className="py-4" data-row data-available={r.available}>
            <div className="flex items-start justify-between gap-3">
              <Link prefetch={false} href={r.href} className="min-w-0 text-body font-semibold text-ink hover:text-navy hover:underline">
                {r.name}
              </Link>
              <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-small font-medium ${r.available ? "bg-[#dcfce7] text-[#166534]" : "bg-soft text-muted-foreground"}`}>
                {r.available ? labels.available : sel === 0 ? labels.notToday : labels.notThisDay}
              </span>
            </div>
            {r.available && r.time ? (
              <p className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-small text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="size-4 text-navy" aria-hidden />
                  {r.time}
                </span>
                {r.room ? (
                  <span className="inline-flex items-center gap-1.5">
                    <DoorOpen className="size-4 text-navy" aria-hidden />
                    {labels.room}: {r.room}
                  </span>
                ) : null}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
