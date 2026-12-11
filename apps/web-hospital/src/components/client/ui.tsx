"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@nmh/ui/components/button";
import { Label } from "@nmh/ui/components/label";
import { cn } from "@nmh/ui/lib/utils";

/** Indian mobile: 10 digits starting 6-9 (the API normalises +91 too). */
export const MOBILE = /^[6-9]\d{9}$/;
export const digits = (v: string, max: number) => v.replace(/\D/g, "").slice(0, max);
/** Full name: 2-60 characters, letters (any script, incl. Telugu vowel signs) and single spaces (same rule as the API's PersonName). */
export const PERSON_NAME = /^[\p{L}\p{M}‌‍]+(?: [\p{L}\p{M}‌‍]+)*$/u;
export const validName = (v: string) => {
  const s = v.trim();
  return s.length >= 2 && s.length <= 60 && PERSON_NAME.test(s);
};
/** A practical email check (the API re-validates). */
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** One form field: label, control, and the inline error that says how to fix it (10.2 #7). */
export function Field({ id, label, error, hint, children, className }: { id: string; label: string; error?: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id} className="text-body font-medium">
        {label}
      </Label>
      {children}
      {hint && !error ? <p className="text-small text-muted-foreground">{hint}</p> : null}
      {error ? (
        <p id={`${id}-err`} className="text-small font-medium text-red" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const inputCls = "h-12 w-full rounded-base border border-line bg-white px-3 text-body text-ink outline-none focus-visible:border-navy focus-visible:ring-2 focus-visible:ring-navy/30 aria-[invalid=true]:border-red";

export function Submit({ busy, children, className, disabled, testId }: { busy?: boolean; children: React.ReactNode; className?: string; disabled?: boolean; testId?: string }) {
  return (
    <Button type="submit" className={cn("h-12 min-w-[var(--width-btn)] text-body", className)} disabled={busy || disabled} data-testid={testId}>
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </Button>
  );
}

/** "It worked, here is what happens next" (10.2 #9). */
export function Done({ title, sub, children, testId }: { title: string; sub?: string; children?: React.ReactNode; testId?: string }) {
  return (
    <div className="rounded-panel bg-soft p-6 text-center" role="status" data-testid={testId}>
      <CheckCircle2 className="mx-auto size-12 text-whatsapp" aria-hidden />
      <p className="mt-3 text-h3 font-bold text-navy">{title}</p>
      {sub ? <p className="mt-2 text-body">{sub}</p> : null}
      {children}
    </div>
  );
}

export function Notice({ text, tone = "info" }: { text: string; tone?: "info" | "error" }) {
  if (!text) return null;
  return (
    <p className={cn("rounded-base px-4 py-3 text-body", tone === "error" ? "bg-red/10 font-medium text-red" : "bg-soft text-ink")} role={tone === "error" ? "alert" : "status"}>
      {text}
    </p>
  );
}
