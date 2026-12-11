"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Photo } from "@/components/sections";
import { openState, useIstMinute } from "@/components/open-status";
import type { Media } from "@/lib/types";

export type OpdDoctor = { id: string; name: string; dept: string; href: string; photo: Media | null; start: number; end: number; time: string };

const ring = { now: "ring-[#22c55e]", later: "ring-[#f59e0b]", done: "ring-line", none: "ring-line" } as const;
const dot = { now: "bg-[#22c55e]", later: "bg-[#f59e0b]", done: "bg-[#9ca3af]", none: "bg-[#9ca3af]" } as const;

/**
 * "Today at the hospital" as real people: a navy block with the live count, and beside it a strip of
 * today's OPD doctors (round photo, name, department, time) that drifts sideways by itself and pauses
 * on hover. Each photo's ring and mark say Now / Later / Done, worked out from the visitor's clock (IST).
 */
export function OpdNow({ doctors, locale, labels }: { doctors: OpdDoctor[]; locale: string; labels: { live: string; title: string; count: string; nowCount: string; seeAll: string; seeAllHref: string; now: string; later: string; done: string; none: string } }) {
  const minute = useIstMinute();
  const stateOf = (d: OpdDoctor) => (minute === null ? "none" : openState([{ start: d.start, end: d.end }], minute).state);
  const nowCount = minute === null ? null : doctors.filter((d) => stateOf(d) === "now").length;
  const word = { now: labels.now, later: labels.later, done: labels.done, none: "" } as const;

  return (
    <div className="grid overflow-hidden rounded-[28px] bg-white ring-1 ring-line/70 lg:grid-cols-[18rem_minmax(0,1fr)]" data-testid="opd-now">
      <div className="relative isolate overflow-hidden bg-gradient-to-br from-navy to-navy-deep px-6 py-6 text-white md:px-8 md:py-8">
        <div className="absolute -right-16 -top-20 -z-10 h-56 w-56 rounded-full bg-sky/25 blur-3xl" aria-hidden />
        <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-small font-semibold ring-1 ring-white/20">
          <span className="live-dot relative inline-block size-2.5 rounded-full bg-[#4ade80]" aria-hidden />
          {labels.live}
        </p>
        <h2 className="mt-4 text-h3 font-bold leading-tight md:text-h2">{labels.title}</h2>
        <p className="mt-3 flex items-baseline gap-2">
          <span className="text-[3rem] font-light leading-none tabular-nums">{doctors.length}</span>
          <span className="text-small text-sky">{labels.count}</span>
        </p>
        {nowCount !== null ? (
          <p className="mt-2 text-small text-white/75" data-dynamic>
            <span className="font-semibold text-[#4ade80]">{nowCount}</span> {labels.nowCount}
          </p>
        ) : (
          <p className="mt-2 h-5" aria-hidden />
        )}
        <Link prefetch={false} href={labels.seeAllHref} className="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-small font-semibold text-navy transition-colors hover:bg-soft">
          {labels.seeAll}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>
      <div className="marquee relative flex items-center overflow-hidden py-6 [mask-image:linear-gradient(90deg,transparent,#000_5%,#000_95%,transparent)]">
        <div className="marquee-track" style={{ animationDuration: `${Math.max(30, doctors.length * 3)}s` }}>
          {[0, 1].map((copy) => (
            <ul key={copy} className={`flex shrink-0 ${copy ? "marquee-copy" : ""}`} aria-hidden={copy ? true : undefined}>
              {doctors.map((d) => {
                const st = stateOf(d);
                return (
                  <li key={d.id} className="w-40 shrink-0 px-3 md:w-44" data-doctor={d.id}>
                    <Link prefetch={false} href={d.href} tabIndex={copy ? -1 : undefined} className="group flex flex-col items-center text-center">
                      <span className="relative">
                        <Photo media={d.photo} locale={locale} sizes="96px" className={`size-24 rounded-full bg-soft ring-4 ring-offset-2 transition-transform duration-300 group-hover:scale-105 ${ring[st]}`} />
                        {st !== "none" ? (
                          <span className="absolute -bottom-1 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[0.75rem] font-semibold text-ink shadow ring-1 ring-line" data-dynamic>
                            <span className={`size-1.5 rounded-full ${dot[st]}`} aria-hidden />
                            {word[st]}
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-4 line-clamp-2 text-small font-semibold leading-snug text-ink group-hover:text-navy group-hover:underline">{d.name}</span>
                      <span className="mt-0.5 line-clamp-1 text-[0.8125rem] text-muted-foreground">{d.dept}</span>
                      <span className="mt-0.5 text-[0.8125rem] font-medium text-navy">{d.time}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ))}
        </div>
      </div>
    </div>
  );
}
