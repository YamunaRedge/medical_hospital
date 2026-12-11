"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { SearchBox } from "@nmh/ui/shell/search-box";
import { searchHrefFor, useSuggest } from "@/components/shell/use-suggest";
import type { Media } from "@/lib/types";

/**
 * Full-bleed hero photos that cross-fade to the next one every 5 seconds, each with a slow zoom.
 * No dots and no pause button (owner's choice, 2026-11-14). It stops while the tab is hidden, and with
 * reduced motion (a visitor's system setting) the first photo stays still: no zoom, no auto-advance.
 */
export function HeroSlides({ slides, locale, intervalMs = 5000, transitionMs = 1400, autoplay = true }: { slides: Media[]; locale: string; intervalMs?: number; transitionMs?: number; autoplay?: boolean }) {
  const [i, setI] = useState(0);
  const [still, setStill] = useState(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (still || hovered || !autoplay || slides.length < 2) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") setI((n) => (n + 1) % slides.length);
    }, intervalMs);
    return () => clearInterval(id);
  }, [still, hovered, slides.length, intervalMs, autoplay]);

  return (
    <div className="absolute inset-0 -z-10 overflow-hidden" data-testid="hero-slides" data-active={i} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      {slides.map((m, k) => (
        <div key={m.url} className="absolute inset-0 ease-in-out" style={{ opacity: k === i ? 1 : 0, transitionProperty: "opacity", transitionDuration: `${transitionMs}ms` }} aria-hidden={k !== i}>
          <Image
            src={m.url}
            alt={k === i ? (locale === "en" ? m.altEn : m.altTe) : ""}
            fill
            sizes="(max-width: 1024px) 400vw, 100vw"
            quality={95}
            priority={k === 0}
            loading={k === 0 ? undefined : "lazy"}
            className="object-cover"
            style={{ objectPosition: m.focalX !== null && m.focalY !== null ? `${m.focalX * 100}% ${m.focalY * 100}%` : "50% 40%" }}
          />
        </div>
      ))}
    </div>
  );
}

/** The big search bar in the hero (same type-ahead as the header search). */
export function HeroSearch({ locale, label, placeholder, typeLabels }: { locale: string; label: string; placeholder: string; typeLabels: Record<string, string> }) {
  const suggest = useSuggest(locale, typeLabels);
  return <SearchBox variant="hero" label={label} placeholder={placeholder} suggest={suggest} searchHref={searchHrefFor(locale)} />;
}
