import Image from "next/image";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { cn } from "@nmh/ui/lib/utils";
import type { Media } from "@/lib/types";

/** Section heading in two styles on one line (10.5b), with the lead beside it on desktop. */
export function SectionHead({ a, b, lead, action, id, as: H = "h2" }: { a: string; b: string; lead?: string; action?: { label: string; href: string }; id?: string; as?: "h1" | "h2" }) {
  return (
    <div className="two-col items-end" data-align="section-head">
      <H id={id} className={cn("h-split text-h2 text-ink md:text-[2.25rem] md:leading-tight", H === "h1" && "md:text-h1")}>
        {a} <em>{b}</em>
      </H>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        {lead ? <p className="max-w-2xl text-body text-muted-foreground">{lead}</p> : <span />}
        {action ? (
          <Link prefetch={false} href={action.href} className="inline-flex h-11 shrink-0 items-center gap-1 text-body font-semibold text-navy underline-offset-4 hover:underline">
            {action.label}
            <ChevronRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}

/** One band of the page: shared gutter and max width (10.5), vertical rhythm. */
/** `reveal`: the content rises softly into place as it scrolls into view (CSS only; off with reduced motion). */
export function Band({ children, className, tone = "plain", id, labelledBy, reveal }: { children: React.ReactNode; className?: string; tone?: "plain" | "soft" | "navy"; id?: string; labelledBy?: string; reveal?: boolean }) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={cn("py-6 md:py-8", tone === "soft" && "bg-soft/60", tone === "navy" && "bg-navy-hero text-white", className)}>
      <div className={cn("page", reveal && "reveal")}>{children}</div>
    </section>
  );
}

/** A large soft panel (radius 20, generous padding): few, large panels per section, never small card grids. */
export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-panel bg-white p-6 shadow-[0_12px_40px_-24px_rgba(1,28,54,0.25)] ring-1 ring-line/70 md:p-8", className)}>{children}</div>;
}

/** Photo with a consistent crop and the duotone treatment for drawn/stock placeholders (10.1). */
export function Photo({ media, locale, sizes, className, priority, duotone, cutout }: { media: Media | null | undefined; locale: string; sizes: string; className?: string; priority?: boolean; duotone?: boolean; cutout?: boolean }) {
  if (!media) return <div className={cn("bg-gradient-to-br from-navy to-sky", className)} aria-hidden />;
  const alt = locale === "en" ? media.altEn : media.altTe;
  // `cutout`: a transparent portrait shown whole, standing on the bottom edge (never cropped).
  const pos = cutout ? "50% 100%" : media.focalX !== null && media.focalY !== null ? `${media.focalX * 100}% ${media.focalY * 100}%` : "50% 40%";
  return (
    <div className={cn("relative overflow-hidden", duotone && "duotone-wrap", className)}>
      <Image src={media.url} alt={alt} fill sizes={sizes} priority={priority} className={cn(cutout ? "object-contain" : "object-cover", duotone && "duotone")} style={{ objectPosition: pos }} unoptimized={media.url.endsWith(".svg")} />
    </div>
  );
}

/** Breadcrumbs + H1 + one-line summary + the action (10.2 #5). */
export function PageHead({ crumbs, title, summary, children }: { crumbs: { label: string; href?: string }[]; title: string; summary?: string; children?: React.ReactNode }) {
  return (
    <div className="border-b border-line bg-white">
      <div className="page py-8 md:py-10">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1 text-small text-muted-foreground">
            {crumbs.map((c, i) => (
              <li key={c.label} className="flex items-center gap-1">
                {i > 0 ? <ChevronRight className="size-3.5" aria-hidden /> : null}
                {c.href ? (
                  <Link prefetch={false} href={c.href} className="hover:text-navy hover:underline">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="page">{c.label}</span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <h1 className="mt-3 text-h1 font-bold text-ink" data-align="h1">
          {title}
        </h1>
        {summary ? <p className="mt-2 max-w-3xl text-body text-muted-foreground">{summary}</p> : null}
        {children ? <div className="mt-5 flex flex-wrap gap-3">{children}</div> : null}
      </div>
    </div>
  );
}

/** Next-step strip on every page (Book, Call, Directions) (5). */
export function NextStep({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Band>
      <div className="flex flex-col gap-4 rounded-panel bg-navy p-6 text-white md:flex-row md:items-center md:justify-between md:p-8">
        <p className="text-h3 font-semibold">{title}</p>
        <div className="flex flex-wrap gap-3">{children}</div>
      </div>
    </Band>
  );
}

export function Disclaimer({ text }: { text: string }) {
  return (
    <div className="page">
      <p className="rounded-base border border-line bg-white px-4 py-3 text-small text-muted-foreground">{text}</p>
    </div>
  );
}

export function Updated({ label }: { label: string }) {
  return <p className="text-small text-muted-foreground">{label}</p>;
}
