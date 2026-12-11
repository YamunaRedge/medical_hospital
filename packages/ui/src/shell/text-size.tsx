"use client";

import { useEffect, useState } from "react";
import { cn } from "../lib/utils";

const KEY = "nmh_text_size";
type Size = "sm" | "md" | "lg";

/** A-/A/A+ (BUILD_PROMPT 10.2 #6): scales the root font size, so the whole layout grows with it. */
export function TextSize({ labels }: { labels: { textSize: string; smaller: string; normal: string; larger: string } }) {
  const [size, setSize] = useState<Size>("md");
  useEffect(() => {
    try {
      const s = localStorage.getItem(KEY) as Size | null;
      if (s === "sm" || s === "lg") setSize(s);
    } catch {
      /* storage blocked: default size */
    }
  }, []);
  useEffect(() => {
    const el = document.documentElement;
    if (size === "md") el.removeAttribute("data-text-size");
    else el.setAttribute("data-text-size", size);
    try {
      localStorage.setItem(KEY, size);
    } catch {
      /* ignore */
    }
  }, [size]);
  const opts: [Size, string, string][] = [
    ["sm", "A-", labels.smaller],
    ["md", "A", labels.normal],
    ["lg", "A+", labels.larger],
  ];
  return (
    <div role="group" aria-label={labels.textSize} className="flex items-center">
      {opts.map(([s, glyph, label]) => (
        <button
          key={s}
          type="button"
          aria-label={`${glyph} ${label}`}
          aria-pressed={size === s}
          onClick={() => setSize(s)}
          className={cn("h-8 w-9 rounded-base text-small font-medium transition-colors hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-white", size === s && "bg-white/20")}
        >
          {glyph}
        </button>
      ))}
    </div>
  );
}
