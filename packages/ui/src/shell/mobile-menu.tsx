"use client";

import Link from "next/link";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle } from "../components/sheet";
import { SearchBox, type Suggest } from "./search-box";
import type { NavLink } from "./types";

/** The hamburger sheet listing every page (loaded on the first tap, out of the first-load JS). */
export default function MobileMenu({
  open,
  onOpenChange,
  title,
  searchLabel,
  suggest,
  searchHref,
  allPages,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  searchLabel: string;
  suggest: Suggest;
  searchHref: (q: string) => string;
  allPages: { title: string; links: NavLink[] }[];
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="no-scrollbar w-[min(92vw,420px)] overflow-x-hidden overflow-y-auto overscroll-y-contain p-0" data-testid="mobile-menu">
        <SheetHeader className="border-b border-line px-5 py-4">
          <SheetTitle className="text-h3 text-navy">{title}</SheetTitle>
        </SheetHeader>
        <div className="px-5 py-4">
          <SearchBox label={searchLabel} suggest={suggest} searchHref={searchHref} />
        </div>
        <nav aria-label={title} className="px-5 pb-28">
          {allPages.map((g) => (
            <div key={g.title} className="border-t border-line py-3">
              <p className="text-small font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</p>
              <ul className="mt-2">
                {g.links.map((l) => (
                  <li key={l.href}>
                    <SheetClose asChild>
                      <Link prefetch={false} href={l.href} target={l.external ? "_blank" : undefined} className="flex min-h-11 items-center text-body font-medium text-ink hover:text-navy">
                        {l.label}
                      </Link>
                    </SheetClose>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
