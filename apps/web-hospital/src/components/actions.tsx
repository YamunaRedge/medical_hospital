"use client";

import Link from "next/link";
import { ArrowRight, CalendarCheck, FlaskConical, MapPin, MessageCircle, Phone, Siren } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";
import { openBooking, type BookDetail } from "@nmh/ui/shell/types";
import { track } from "@/lib/analytics";

// One height for every action button in a row and a shared minimum width. On phones a long Telugu
// label may wrap inside the button (never past the screen edge); from 640px up labels stay on one line.
const base =
  "inline-flex min-h-12 max-w-full min-w-[var(--width-btn)] shrink-0 items-center justify-center gap-2 whitespace-normal rounded-base px-5 py-2 text-center text-body font-semibold leading-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 sm:h-12 sm:whitespace-nowrap sm:py-0";
export const tone = {
  primary: "bg-navy text-white hover:bg-navy-deep focus-visible:outline-navy",
  light: "bg-white text-navy hover:bg-soft focus-visible:outline-white",
  outline: "border border-current bg-transparent hover:bg-white/10",
  danger: "bg-red text-white hover:brightness-110 focus-visible:outline-red",
  whatsapp: "bg-whatsapp text-white hover:brightness-110",
};
type Tone = keyof typeof tone;

/** Every action button shares one height and one width (10.5). */
/** `arrow`: a compact "Book ->" style (label then an arrow, no calendar icon). `aria` names the action in full. */
export function BookButton({ label, detail, t = "primary", className, testId, arrow, aria }: { label: string; detail?: BookDetail; t?: Tone; className?: string; testId?: string; arrow?: boolean; aria?: string }) {
  return (
    <button type="button" className={cn(base, tone[t], className)} onClick={() => openBooking(detail)} data-testid={testId} aria-label={aria}>
      {arrow ? null : <CalendarCheck className="size-5" aria-hidden />}
      {label}
      {arrow ? <ArrowRight className="size-4" aria-hidden /> : null}
    </button>
  );
}

/** Opens the Book Test store (tests and packages, then the checkout form). */
export function BookTestButton({ label, href, t = "outline", className, testId }: { label: string; href: string; t?: Tone; className?: string; testId?: string }) {
  return (
    <Link prefetch={false} href={href} className={cn(base, tone[t], className)} data-testid={testId}>
      <FlaskConical className="size-5" aria-hidden />
      {label}
    </Link>
  );
}

export function CallButton({ label, href, t = "outline", className, event = "call_click" }: { label: string; href: string; t?: Tone; className?: string; event?: "call_click" }) {
  return (
    <a href={href} className={cn(base, tone[t], className)} onClick={() => track(event)}>
      <Phone className="size-5" aria-hidden />
      {label}
    </a>
  );
}

export function DirectionsButton({ label, href, t = "outline", className }: { label: string; href: string; t?: Tone; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener" className={cn(base, tone[t], className)} onClick={() => track("directions_click")}>
      <MapPin className="size-5" aria-hidden />
      {label}
    </a>
  );
}

export function WhatsAppButton({ label, href, className }: { label: string; href: string; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener" className={cn(base, tone.whatsapp, className)} onClick={() => track("whatsapp_click")}>
      <MessageCircle className="size-5" aria-hidden />
      {label}
    </a>
  );
}

export function EmergencyButton({ label, href, className }: { label: string; href: string; className?: string }) {
  return (
    <Link prefetch={false} href={href} className={cn(base, tone.danger, className)}>
      <Siren className="size-5" aria-hidden />
      {label}
    </Link>
  );
}
