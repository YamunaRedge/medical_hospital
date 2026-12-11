"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Search } from "lucide-react";

export interface SuggestHit {
  label: string;
  hint: string;
  href: string;
}
/** Fetches type-ahead hits (the app calls the API's /v1/public/search/suggest). */
export type Suggest = (q: string, signal: AbortSignal) => Promise<SuggestHit[]>;

/** Header search with type-ahead (combobox pattern; Enter opens the full results page). */
/** `hero`: the large rounded search bar over the home hero photo (placeholder may differ from the label). */
export function SearchBox({ label, suggest, searchHref, variant = "default", placeholder }: { label: string; suggest: Suggest; searchHref: (q: string) => string; variant?: "default" | "hero"; placeholder?: string }) {
  const hero = variant === "hero";
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SuggestHit[]>([]);
  const [active, setActive] = useState(-1);
  const [open, setOpen] = useState(false);
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setHits([]);
      return;
    }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      suggest(q.trim(), ctl.signal)
        .then((h) => {
          setHits(h);
          setActive(-1);
          setOpen(true);
        })
        .catch(() => undefined);
    }, 150);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, suggest]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  return (
    <div ref={box} className={hero ? "relative w-full" : "relative w-full lg:w-64"}>
      <form
        role="search"
        action={searchHref("")}
        onSubmit={(e) => {
          if (active >= 0 && hits[active]) {
            e.preventDefault();
            window.location.assign(hits[active]!.href);
          }
        }}
      >
        <label className="sr-only" htmlFor={`${listId}-q`}>
          {label}
        </label>
        <Search className={hero ? "pointer-events-none absolute left-5 top-1/2 size-5 -translate-y-1/2 text-navy" : "pointer-events-none absolute left-3 top-1/2 size-5 -translate-y-1/2 text-muted-foreground"} aria-hidden />
        <input
          id={`${listId}-q`}
          name="q"
          type="search"
          role="combobox"
          aria-expanded={open && hits.length > 0}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          autoComplete="off"
          placeholder={placeholder ?? label}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => hits.length && setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(hits.length - 1, a + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(-1, a - 1));
            } else if (e.key === "Escape") setOpen(false);
          }}
          className={
            hero
              ? "h-14 w-full rounded-full border border-white/40 bg-white/95 pl-12 pr-5 text-body text-ink shadow-[0_18px_40px_-20px_rgba(0,0,0,0.6)] backdrop-blur placeholder:text-muted-foreground focus:border-white focus:bg-white focus:outline-none focus:ring-4 focus:ring-white/30 md:h-16 md:pl-14 md:text-[1.125rem]"
              : "h-11 w-full rounded-base border border-line bg-bg pl-10 pr-3 text-body text-ink placeholder:text-muted-foreground focus:border-navy focus:bg-white focus:outline-none focus:ring-2 focus:ring-navy/20"
          }
        />
      </form>
      {open && hits.length > 0 ? (
        <ul id={listId} role="listbox" className={`absolute left-0 right-0 z-50 overflow-hidden rounded-base border border-line bg-white py-1 shadow-lg ${hero ? "top-[calc(100%+8px)] text-left" : "top-12"}`}>
          {hits.map((h, i) => (
            <li key={h.href} id={`${listId}-${i}`} role="option" aria-selected={i === active}>
              <Link prefetch={false} href={h.href} onClick={() => setOpen(false)} className={`flex min-h-12 flex-col justify-center px-4 py-1.5 hover:bg-soft ${i === active ? "bg-soft" : ""}`}>
                <span className="truncate text-body font-medium text-ink">{h.label}</span>
                <span className="truncate text-small text-muted-foreground">{h.hint}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
