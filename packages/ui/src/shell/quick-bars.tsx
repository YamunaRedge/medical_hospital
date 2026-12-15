"use client";

import Link from "next/link";
import { CalendarCheck, MapPin, MessageCircle, Phone, Siren } from "lucide-react";
import { cn } from "../lib/utils";
import { openBooking, type Contact, type ShellLabels } from "./types";

const telHref = (p: string) => `tel:${p.replace(/\(.*\)/, "").replace(/[^\d+]/g, "")}`;
const waHref = (n: string) => `https://wa.me/${n.replace(/\D/g, "")}`;

/** The five things a local needs, one tap away on every mobile page (10.2 #2). */
export function MobileBar({ labels, contact, emergencyHref }: { labels: ShellLabels; contact: Contact; emergencyHref: string }) {
  const cell = "flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-[0.8125rem] font-medium leading-tight";
  return (
    <nav aria-label="Quick actions" data-testid="mobile-bar" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-16px_rgba(1,28,54,0.4)] md:hidden" data-print="hide">
      <a href={telHref(contact.reception)} className={cn(cell, "text-navy")}>
        <Phone className="size-5" aria-hidden />
        <span className="truncate">{labels.call}</span>
      </a>
      <a href={waHref(contact.whatsapp)} target="_blank" rel="noopener" className={cn(cell, "text-whatsapp")}>
        <MessageCircle className="size-5" aria-hidden />
        <span className="truncate">{labels.whatsapp}</span>
      </a>
      <a href={contact.mapsUrl} target="_blank" rel="noopener" className={cn(cell, "text-navy")}>
        <MapPin className="size-5" aria-hidden />
        <span className="truncate">{labels.directions}</span>
      </a>
      <Link prefetch={false} href={emergencyHref} className={cn(cell, "bg-red text-white")}>
        <Siren className="size-5" aria-hidden />
        <span className="truncate">{labels.emergency}</span>
      </Link>
      <button type="button" onClick={() => openBooking()} className={cn(cell, "bg-navy text-white")}>
        <CalendarCheck className="size-5" aria-hidden />
        <span className="truncate">{labels.bookShort}</span>
      </button>
    </nav>
  );
}

/** Desktop slim side panel (WhatsApp / Call / Emergency) and the floating helper button (10.5b). */
export function SidePanel({ labels, contact, emergencyHref }: { labels: ShellLabels; contact: Contact; emergencyHref: string }) {
  const tile = "flex w-[4.5rem] flex-col items-center gap-1 break-words px-1 py-3 text-center text-[0.75rem] font-medium leading-tight text-white";
  return (
    <>
      <aside aria-label="Contact" className="fixed right-0 top-1/2 z-30 hidden -translate-y-1/2 overflow-hidden rounded-l-panel shadow-lg md:flex md:flex-col" data-print="hide">
        <a href={waHref(contact.whatsapp)} target="_blank" rel="noopener" className={cn(tile, "bg-whatsapp")}>
          <MessageCircle className="size-5" aria-hidden />
          {labels.whatsapp}
        </a>
        <a href={telHref(contact.reception)} className={cn(tile, "bg-navy")}>
          <Phone className="size-5" aria-hidden />
          {labels.call}
        </a>
        <Link prefetch={false} href={emergencyHref} className={cn(tile, "bg-red")}>
          <Siren className="size-5" aria-hidden />
          {labels.emergency}
        </Link>
      </aside>
      <a
        href={waHref(contact.whatsapp)}
        target="_blank"
        rel="noopener"
        className="fixed bottom-20 right-4 z-30 inline-flex size-12 items-center justify-center gap-2 rounded-full bg-whatsapp text-small font-semibold text-white shadow-lg md:bottom-6 md:right-20 md:w-auto md:px-4"
        data-print="hide"
        data-testid="help-fab"
      >
        <MessageCircle className="size-5" aria-hidden />
        {/* Phones: a round icon only (the label would cover page content); the name stays for screen readers. */}
        <span className="sr-only md:not-sr-only">{labels.needHelp}</span>
      </a>
    </>
  );
}
