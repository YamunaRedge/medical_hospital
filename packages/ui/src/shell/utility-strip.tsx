import Link from "next/link";
import { Ambulance, GraduationCap, MessageCircle, Phone, Siren } from "lucide-react";
import { IstClock } from "./ist-clock";
import { TextSize } from "./text-size";
import type { Contact, ShellLabels } from "./types";

const telHref = (p: string) => `tel:${p.replace(/\(.*\)/, "").replace(/[^\d+]/g, "")}`;

/** Thin top strip: emergency, ambulance, enquiry, WhatsApp, language, text size, college (5 > site-wide). */
export function UtilityStrip({ labels, contact, langHref, collegeHref, lang }: { labels: ShellLabels; contact: Contact; langHref: string; collegeHref: string | null; lang: string }) {
  const item = "h-10 items-center gap-1.5 whitespace-nowrap px-2 text-small hover:underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-white";
  return (
    <div className="bg-navy-deep text-white" data-print="hide">
      <div className="page flex h-10 items-center justify-between gap-2 overflow-hidden">
        <div className="flex min-w-0 items-center">
          <a href={telHref(contact.emergency)} className={`${item} inline-flex min-w-0 font-semibold text-white`}>
            <Siren className="size-4 text-[#ff8a95]" aria-hidden />
            <span className="truncate">{labels.emergency}: {contact.emergency}</span>
          </a>
          <a href={telHref(contact.ambulance)} className={`${item} hidden md:inline-flex`}>
            <Ambulance className="size-4" aria-hidden />
            <span>{labels.ambulance}</span>
          </a>
          <a href={telHref(contact.reception)} className={`${item} hidden lg:inline-flex`}>
            <Phone className="size-4" aria-hidden />
            <span>{labels.enquiry}</span>
          </a>
          <a href={`https://wa.me/${contact.whatsapp.replace(/\D/g, "")}`} className={`${item} hidden lg:inline-flex`} target="_blank" rel="noopener">
            <MessageCircle className="size-4" aria-hidden />
            <span>{labels.whatsapp}</span>
          </a>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <div className="hidden md:block">
            <IstClock lang={lang} />
          </div>
          {collegeHref ? (
            <a href={collegeHref} className={`${item} hidden xl:inline-flex`}>
              <GraduationCap className="size-4" aria-hidden />
              <span>{labels.college}</span>
            </a>
          ) : null}
          <div className="hidden sm:block">
            <TextSize labels={labels} />
          </div>
          <Link prefetch={false} href={langHref} hrefLang={lang === "te" ? "en" : "te"} data-testid="lang-switch" className="inline-flex h-8 min-w-20 items-center justify-center rounded-base border border-white/40 px-3 text-small font-semibold hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white" scroll={false}>
            {labels.switchTo}
          </Link>
        </div>
      </div>
    </div>
  );
}
