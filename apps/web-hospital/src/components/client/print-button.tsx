"use client";

import { Printer } from "lucide-react";

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} data-print="hide" className="inline-flex h-12 min-w-[var(--width-btn)] items-center justify-center gap-2 rounded-base border border-navy px-5 text-body font-semibold text-navy hover:bg-soft">
      <Printer className="size-5" aria-hidden />
      {label}
    </button>
  );
}
