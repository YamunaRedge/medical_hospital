"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowRight, ChevronRight } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";
import type { Media } from "@/lib/types";

export interface PanelDept {
  id: string;
  slug: string;
  name: string;
  summary: string;
  media: Media | null;
  services: { slug: string; name: string; summary: string }[];
}

/**
 * Three-panel master-detail (10.5b): specialities list (navy left border + arrow on the active item),
 * a photo panel with the title overlaid, "Know more", a 3-line description and scrolling chips,
 * and a deep navy panel listing the procedures. Collapses to tabs + stacked panels on mobile.
 */
export function ServicesPanel({ depts, locale, labels }: { depts: PanelDept[]; locale: string; labels: { knowMore: string; procedures: string; list: string } }) {
  const [active, setActive] = useState(0);
  const d = depts[active];
  if (!d) return null;
  const href = (p: string) => `/${locale}${p}`;
  return (
    <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)_340px] lg:items-stretch lg:gap-0 lg:overflow-hidden lg:rounded-panel lg:bg-white lg:shadow-[0_12px_40px_-24px_rgba(1,28,54,0.3)] lg:ring-1 lg:ring-line/70" data-testid="services-panel">
      {/* Left: the list (tabs on mobile). */}
      <div role="tablist" aria-label={labels.list} aria-orientation="vertical" className="no-scrollbar flex gap-2 overflow-x-auto lg:max-h-[30rem] lg:flex-col lg:gap-0 lg:overflow-y-auto lg:overflow-x-hidden lg:border-r lg:border-line lg:py-3">
        {depts.map((x, i) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            id={`svc-tab-${x.slug}`}
            aria-selected={i === active}
            aria-controls="svc-panel"
            onClick={() => setActive(i)}
            className={cn(
              "flex h-12 shrink-0 items-center justify-between gap-3 whitespace-nowrap rounded-full border px-4 text-body transition-colors lg:h-14 lg:rounded-none lg:border-0 lg:border-l-4 lg:px-5",
              i === active ? "border-navy bg-navy text-white lg:bg-soft lg:font-semibold lg:text-navy" : "border-line bg-white text-ink hover:text-navy lg:border-transparent",
            )}
          >
            <span className="truncate">{x.name}</span>
            <ChevronRight className={cn("hidden size-4 shrink-0 lg:block", i === active ? "opacity-100" : "opacity-0")} aria-hidden />
          </button>
        ))}
      </div>

      {/* Middle: photo header with the title, Know more, description, chips. */}
      <div id="svc-panel" role="tabpanel" aria-labelledby={`svc-tab-${d.slug}`} className="min-w-0 overflow-hidden rounded-panel bg-white ring-1 ring-line/70 lg:rounded-none lg:ring-0">
        <div className="relative h-56 bg-navy-hero md:h-64">
          {d.media ? <Image src={d.media.url} alt={locale === "en" ? d.media.altEn : d.media.altTe} fill sizes="(min-width:1024px) 640px, 100vw" className="object-cover opacity-80" unoptimized={d.media.url.endsWith(".svg")} /> : null}
          <div className="absolute inset-0 bg-gradient-to-t from-navy-hero via-navy-hero/40 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-4 p-6">
            <h3 className="text-h2 font-bold text-white">{d.name}</h3>
            <Link prefetch={false} href={href(`/departments/${d.slug}`)} className="inline-flex h-11 shrink-0 items-center gap-1 rounded-base bg-white px-4 text-small font-semibold text-navy hover:bg-soft">
              {labels.knowMore}
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </div>
        </div>
        <div className="space-y-4 p-6">
          <p className="line-clamp-3 text-body text-muted-foreground">{d.summary}</p>
          <div className="no-scrollbar -mx-6 flex gap-2 overflow-x-auto px-6">
            {d.services.slice(0, 8).map((s) => (
              <Link key={s.slug} prefetch={false} href={href(`/services/${s.slug}`)} className="inline-flex h-10 shrink-0 items-center rounded-full border border-line bg-bg px-4 text-small text-navy hover:border-navy">
                {s.name}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* Right: deep navy panel with the procedure list. */}
      <div className="rounded-panel bg-gradient-to-b from-navy to-navy-hero p-6 text-white lg:rounded-none">
        <p className="text-small font-semibold uppercase tracking-wide text-sky">{labels.procedures}</p>
        <ul className="mt-3 divide-y divide-white/15">
          {d.services.slice(0, 7).map((s) => (
            <li key={s.slug}>
              <Link prefetch={false} href={href(`/services/${s.slug}`)} className="flex min-h-12 items-center justify-between gap-3 py-2 text-body hover:text-sky">
                <span className="min-w-0 truncate">{s.name}</span>
                <ChevronRight className="size-4 shrink-0" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
