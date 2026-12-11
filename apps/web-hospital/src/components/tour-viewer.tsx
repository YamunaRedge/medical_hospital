"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Camera, Rotate3d } from "lucide-react";
import { Photo } from "@/components/sections";
import type { Media } from "@/lib/types";

export type TourStop = { slug: string; name: string; desc: string; photo: Media | null; embedUrl?: string | null };

/**
 * Virtual tour: the list of stops and a large viewer with Previous / Next (and the arrow keys).
 * A stop with `embedUrl` (a https link, e.g. a 360-degree tour) shows it in a sandboxed frame instead
 * of the photo; a stop without a photo shows a placeholder until one is added in the admin gallery.
 * The chosen stop is kept in the address (#stop) so it can be shared.
 */
export function TourViewer({ stops, locale, labels }: { stops: TourStop[]; locale: string; labels: { prev: string; next: string; stop: string; stops: string; soon: string; view360: string } }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const k = stops.findIndex((s) => `#${s.slug}` === window.location.hash);
    if (k > 0) setI(k);
  }, [stops]);
  const go = (n: number) => {
    if (stops.length === 0) return;
    const k = (n + stops.length) % stops.length;
    setI(k);
    history.replaceState(null, "", `#${stops[k]!.slug}`);
  };
  if (stops.length === 0) {
    return (
      <div className="rounded-[24px] border border-line bg-white p-8 text-center" data-testid="tour-empty">
        <Camera className="mx-auto size-10 text-navy" strokeWidth={1.25} aria-hidden />
        <p className="mt-3 text-body text-muted-foreground">{labels.soon}</p>
      </div>
    );
  }
  const s = stops[i]!;
  return (
    <div
      className="grid gap-8 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10"
      data-testid="tour"
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(i + 1);
        if (e.key === "ArrowLeft") go(i - 1);
      }}
    >
      <nav aria-label={labels.stops} className="order-2 lg:order-1">
        <p className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{labels.stops}</p>
        <ol className="mt-3 border-t border-line">
          {stops.map((x, k) => (
            <li key={x.slug} className="border-b border-line">
              <button type="button" onClick={() => go(k)} aria-current={k === i ? "step" : undefined} data-stop={x.slug} className={`flex min-h-12 w-full items-center gap-3 py-2 text-left text-body transition-colors ${k === i ? "font-semibold text-navy" : "text-ink hover:text-navy"}`}>
                <span className={`flex size-7 shrink-0 items-center justify-center rounded-full text-small ${k === i ? "bg-navy text-white" : "bg-soft text-navy"}`}>{k + 1}</span>
                {x.name}
              </button>
            </li>
          ))}
        </ol>
      </nav>
      <section className="order-1 min-w-0 lg:order-2" aria-live="polite" data-testid="tour-viewer" data-current={s.slug}>
        <div className="relative aspect-[16/10] overflow-hidden rounded-[24px] bg-navy-hero">
          {s.embedUrl ? (
            <iframe src={s.embedUrl} title={`${s.name} - ${labels.view360}`} className="absolute inset-0 size-full" sandbox="allow-scripts allow-same-origin" allow="fullscreen; gyroscope; accelerometer" loading="lazy" />
          ) : s.photo ? (
            <Photo key={s.slug} media={s.photo} locale={locale} sizes="(min-width: 1024px) 60vw, 100vw" className="absolute inset-0 animate-[reveal_500ms_ease-out_both]" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-navy to-navy-deep text-white/80" data-testid="tour-placeholder">
              <Camera className="size-12" strokeWidth={1.25} aria-hidden />
              <p className="text-body">{labels.soon}</p>
            </div>
          )}
          <p className="absolute left-4 top-4 rounded-full bg-black/45 px-3 py-1 text-small font-semibold text-white backdrop-blur">{labels.stop.replace("{n}", String(i + 1)).replace("{total}", String(stops.length))}</p>
          {s.embedUrl ? (
            <p className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-small font-semibold text-white">
              <Rotate3d className="size-4" aria-hidden />
              {labels.view360}
            </p>
          ) : null}
        </div>
        <div className="mt-5 flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div className="min-w-0">
            <h2 className="text-h2 font-bold text-ink">{s.name}</h2>
            <p className="mt-1 max-w-2xl text-body text-muted-foreground">{s.desc}</p>
          </div>
          <div className="grid shrink-0 grid-cols-2 gap-3">
            <button type="button" onClick={() => go(i - 1)} className="inline-flex h-12 items-center justify-center gap-2 rounded-base border border-navy px-4 text-small font-semibold text-navy hover:bg-soft" data-testid="tour-prev">
              <ArrowLeft className="size-4" aria-hidden />
              {labels.prev}
            </button>
            <button type="button" onClick={() => go(i + 1)} className="inline-flex h-12 items-center justify-center gap-2 rounded-base bg-navy px-4 text-small font-semibold text-white hover:bg-navy-deep" data-testid="tour-next">
              {labels.next}
              <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
