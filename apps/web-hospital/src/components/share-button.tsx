"use client";

import { useState } from "react";
import { Check, Share2 } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";

/** Native share sheet on phones; otherwise copies the link and says so on the button. */
export function ShareButton({ label, title, copied, className }: { label: string; title: string; copied: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={cn("inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 whitespace-nowrap rounded-base border border-navy px-5 text-body font-semibold text-navy hover:bg-soft", className)}
      aria-live="polite"
      onClick={async () => {
        const url = window.location.href;
        try {
          if (navigator.share) await navigator.share({ title, url });
          else {
            await navigator.clipboard.writeText(url);
            setDone(true);
            setTimeout(() => setDone(false), 3000);
          }
        } catch {
          /* dismissed */
        }
      }}
    >
      {done ? <Check className="size-5" aria-hidden /> : <Share2 className="size-5" aria-hidden />}
      {done ? copied : label}
    </button>
  );
}
