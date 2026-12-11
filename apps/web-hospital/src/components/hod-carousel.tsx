"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";

export interface CarouselLabels {
  region: string;
  prev: string;
  next: string;
  pause: string;
  play: string;
  /** "{n} of {total}: {name}" already filled per slide. */
  slides: string[];
}

const INTERVAL_MS = 5_000;

/**
 * Heads of Department banners: one wide banner at a time, cross-fading.
 * Auto-advances every 5 s and loops; pauses while hovered, while anything inside has focus, while
 * touched, and when the pause button is pressed. With prefers-reduced-motion there is no auto-advance
 * and no animation (arrows and dots only). Swipe left/right on touch screens; arrow keys when focused.
 * All slides share one grid cell, so the banner keeps the height of the tallest one (no layout shift).
 */
export function HodCarousel({ slides, labels }: { slides: React.ReactNode[]; labels: CarouselLabels }) {
  const n = slides.length;
  const [i, setI] = useState(0);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [touch, setTouch] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [reduced, setReduced] = useState(false);
  const startX = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const go = useCallback((to: number) => setI(((to % n) + n) % n), [n]);
  const auto = !reduced && !stopped && n > 1;
  const paused = hover || focus || touch;

  // Restarts on every slide change, so a manual move always gets a full 5 s.
  useEffect(() => {
    if (!auto || paused) return;
    const t = setTimeout(() => go(i + 1), INTERVAL_MS);
    return () => clearTimeout(t);
  }, [auto, paused, i, go]);

  if (!n) return null;
  return (
    <section
      aria-roledescription="carousel"
      aria-label={labels.region}
      className="relative"
      data-testid="hod-carousel"
      data-index={i}
      data-paused={paused || !auto}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setFocus(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setFocus(false)}
      onKeyDown={(e) => {
        if (e.key === "ArrowRight") go(i + 1);
        else if (e.key === "ArrowLeft") go(i - 1);
      }}
      onTouchStart={(e) => {
        setTouch(true);
        startX.current = e.touches[0]?.clientX ?? null;
      }}
      onTouchEnd={(e) => {
        const dx = startX.current === null ? 0 : (e.changedTouches[0]?.clientX ?? startX.current) - startX.current;
        startX.current = null;
        if (Math.abs(dx) > 40) go(dx < 0 ? i + 1 : i - 1);
        setTouch(false);
      }}
      onTouchCancel={() => setTouch(false)}
    >
      {/* Announce changes only when the person is driving it (never every 5 s while it plays). */}
      <div className="grid" aria-live={auto && !paused ? "off" : "polite"}>
        {slides.map((s, k) => (
          <div
            key={k}
            role="group"
            aria-roledescription="slide"
            aria-label={labels.slides[k]}
            aria-hidden={k !== i}
            inert={k !== i}
            data-testid="hod-slide"
            data-active={k === i}
            className={cn("[grid-area:1/1]", reduced ? "" : "transition-opacity duration-700 ease-out", k === i ? "opacity-100" : "pointer-events-none opacity-0")}
          >
            {s}
          </div>
        ))}
      </div>

      {n > 1 ? (
        // Phones: compact and left-aligned, so the round help button at the bottom-right never covers it.
        <div className="mt-5 flex items-center justify-start gap-1.5 sm:justify-center sm:gap-3" data-testid="hod-controls">
          <button type="button" onClick={() => go(i - 1)} aria-label={labels.prev} className="flex size-11 items-center justify-center rounded-full text-navy ring-1 ring-line hover:bg-soft" data-testid="hod-prev">
            <ChevronLeft className="size-5" aria-hidden />
          </button>
          <div className="flex items-center">
            {slides.map((_, k) => (
              // 44px touch target around a small dot.
              <button key={k} type="button" onClick={() => go(k)} aria-label={labels.slides[k]} aria-current={k === i} className="group flex h-11 w-7 items-center justify-center sm:w-11" data-testid="hod-dot">
                <span className={cn("block h-2.5 rounded-full transition-all", k === i ? "w-7 bg-navy" : "w-2.5 bg-line group-hover:bg-navy/50")} />
              </button>
            ))}
          </div>
          <button type="button" onClick={() => go(i + 1)} aria-label={labels.next} className="flex size-11 items-center justify-center rounded-full text-navy ring-1 ring-line hover:bg-soft" data-testid="hod-next">
            <ChevronRight className="size-5" aria-hidden />
          </button>
          {!reduced ? (
            <button type="button" onClick={() => setStopped((v) => !v)} aria-label={stopped ? labels.play : labels.pause} aria-pressed={stopped} className="flex size-11 items-center justify-center rounded-full text-navy hover:bg-soft" data-testid="hod-pause">
              {stopped ? <Play className="size-4" aria-hidden /> : <Pause className="size-4" aria-hidden />}
            </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
