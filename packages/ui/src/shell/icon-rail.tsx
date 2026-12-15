import Link from "next/link";
import type { LucideIcon } from "lucide-react";

export interface RailItem {
  label: string;
  href: string;
  icon: LucideIcon;
}

/** Floating round icon rail on the left of wide desktop pages (10.5b). Labels show on hover/focus. Server-rendered. */
export function IconRail({ items }: { items: RailItem[] }) {
  return (
    <nav aria-label="Quick links" className="quick-action-rail no-scrollbar fixed left-4 top-1/2 z-30 hidden -translate-y-1/2 flex-col gap-3 min-[1440px]:flex" data-print="hide">
      {items.map(({ label, href, icon: Icon }) => (
        <Link key={href} prefetch={false} href={href} className="group relative flex size-12 items-center justify-center rounded-full bg-white text-navy shadow-[0_6px_20px_-8px_rgba(1,28,54,0.45)] ring-1 ring-line transition hover:bg-navy hover:text-white focus-visible:bg-navy focus-visible:text-white">
          <Icon className="size-5" strokeWidth={1.75} aria-hidden />
          <span className="pointer-events-none absolute left-14 whitespace-nowrap rounded-base bg-navy-hero px-3 py-1.5 text-small text-white opacity-0 transition group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden>
            {label}
          </span>
          <span className="sr-only">{label}</span>
        </Link>
      ))}
    </nav>
  );
}
