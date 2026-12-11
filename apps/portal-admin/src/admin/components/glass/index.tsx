/**
 * Glass building blocks (tokens in src/admin/theme.ts, CSS in app/globals.css).
 *  - GlassBackground: the page gradient's three fixed glows.
 *  - GlassPanel: frosted panel for summaries and navigation; lifts on hover only when clickable.
 *  - SolidPanel: white panel for tables, forms, editors and long lists (never dense data on glass).
 *  - HeroPanel: navy page hero with a red glow and one italic serif accent word.
 *  - Button: primary (red pill), secondary (navy pill), tertiary (text).
 */
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export function GlassBackground() {
  return (
    <div className="admin-glows" aria-hidden>
      <span className="teal" />
      <span className="peach" />
      <span className="blue" />
    </div>
  );
}

type PanelProps = { children: ReactNode; className?: string; as?: "section" | "div" | "article" | "aside"; labelledBy?: string; clickable?: boolean };

export function GlassPanel({ children, className, as: Tag = "section", labelledBy, clickable }: PanelProps) {
  return (
    <Tag aria-labelledby={labelledBy} className={cx("glass rounded-[26px] p-5 md:p-6", clickable && "glass-lift cursor-pointer", className)}>
      {children}
    </Tag>
  );
}

export function SolidPanel({ children, className, as: Tag = "section", labelledBy }: Omit<PanelProps, "clickable">) {
  return (
    <Tag aria-labelledby={labelledBy} className={cx("solid rounded-[26px] p-5 md:p-6", className)}>
      {children}
    </Tag>
  );
}

/**
 * Page hero: title with ONE accent word (italic Instrument Serif, #ffb9a0). `title` is split around
 * `accent`, so the accent stays part of the heading text for screen readers.
 */
export function HeroPanel({ eyebrow, title, accent, lead, actions, children, className }: { eyebrow?: string; title: string; accent?: string; lead?: ReactNode; actions?: ReactNode; children?: ReactNode; className?: string }) {
  const parts = accent && title.includes(accent) ? title.split(accent) : [title];
  return (
    <section className={cx("on-dark relative isolate overflow-hidden rounded-[28px] p-6 text-white md:p-8", className)} style={{ background: "linear-gradient(135deg,#0a2540,#0d3a66)" }}>
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 -z-10 size-80 rounded-full" style={{ background: "radial-gradient(circle, rgba(195,17,33,.55), rgba(195,17,33,0) 70%)" }} />
      {eyebrow ? <p className="text-sm font-semibold uppercase tracking-[0.12em] text-white/75">{eyebrow}</p> : null}
      <h1 className="mt-1 text-[1.75rem] font-bold leading-tight md:text-[2.25rem]">
        {parts[0]}
        {parts.length > 1 ? (
          <>
            <em className="font-accent font-normal italic text-accent">
              {accent}
            </em>
            {parts[1]}
          </>
        ) : null}
      </h1>
      {lead ? <div className="mt-2 max-w-2xl text-base text-white/85">{lead}</div> : null}
      {actions ? <div className="mt-5 flex flex-wrap gap-3">{actions}</div> : null}
      {children}
    </section>
  );
}

type Variant = "primary" | "secondary" | "tertiary";
const variants: Record<Variant, string> = {
  primary: "rounded-full px-5 text-white shadow-[0_8px_18px_rgba(195,17,33,.35)] [background:linear-gradient(180deg,#e5362f,#c31121)] hover:brightness-110",
  secondary: "rounded-full bg-navy px-5 text-white hover:bg-navy-deep",
  tertiary: "rounded-full px-3 text-navy hover:bg-navy/5",
};
const base = "inline-flex h-11 items-center justify-center gap-2 text-[15px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-55";

export function Button({ variant = "primary", className, ...rest }: ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" {...rest} className={cx(base, variants[variant], className)} />;
}

export function ButtonLink({ variant = "primary", className, ...rest }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link prefetch={false} {...rest} className={cx(base, variants[variant], className)} />;
}

export { cx };
