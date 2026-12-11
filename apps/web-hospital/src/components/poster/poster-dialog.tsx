"use client";

import Image from "next/image";
import { ArrowRight, X } from "lucide-react";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@nmh/ui/components/dialog";
import type { Poster } from "./poster-host";

/**
 * One marketing poster, centred: rounded photo, headline, one line, one button. Radix Dialog gives the
 * focus trap, Esc, backdrop click and focus return. At most 90% wide and 80% tall; on a short screen
 * the photo shrinks first (the text and button never do), so the button is always on screen.
 */
export default function PosterDialog({ poster, locale, closeLabel, onClose, onCta }: { poster: Poster; locale: string; closeLabel: string; onClose: () => void; onCta: (p: Poster) => void }) {
  const en = locale === "en";
  const title = en ? poster.titleEn : poster.titleTe;
  const body = (en ? poster.bodyEn : poster.bodyTe) ?? "";
  const cta = (en ? poster.ctaLabelEn : poster.ctaLabelTe) ?? "";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        data-poster={poster.id}
        data-testid="poster"
        className="flex max-h-[80vh] w-[90vw] max-w-[28rem] flex-col gap-0 overflow-hidden rounded-[28px] border-0 bg-white p-3 shadow-[0_40px_80px_-30px_rgba(1,28,54,0.6)] sm:max-w-[28rem] md:max-w-[30rem]"
      >
        <div className="relative h-[clamp(9rem,40vh,18rem)] min-h-24 shrink overflow-hidden rounded-[20px] bg-gradient-to-br from-navy to-sky" data-testid="poster-image">
          {poster.media ? (
            <Image src={poster.media.url} alt={en ? poster.media.altEn : poster.media.altTe} fill sizes="(min-width: 768px) 480px, 90vw" className="object-cover" priority />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-navy-hero/40 to-transparent" aria-hidden />
        </div>
        <div className="shrink-0 px-3 pb-3 pt-5 text-center">
          <DialogTitle className="text-[1.5rem] font-bold leading-tight text-ink md:text-[1.75rem]">{title}</DialogTitle>
          <DialogDescription className="mt-2 text-body text-muted-foreground">{body}</DialogDescription>
          {/* No button when the poster has no action or no label (admin: "No button"). */}
          {poster.ctaHref && cta ? <button type="button" onClick={() => onCta(poster)} className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-base bg-red px-6 text-body font-semibold text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red" data-testid="poster-cta" data-cta={poster.ctaHref ?? ""}>
            {cta}
            <ArrowRight className="size-5" aria-hidden />
          </button> : null}
        </div>
        <DialogClose className="absolute right-5 top-5 flex size-11 items-center justify-center rounded-full bg-white/95 text-ink shadow-md ring-1 ring-black/5 transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-navy" aria-label={closeLabel} data-testid="poster-close">
          <X className="size-5" aria-hidden />
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
