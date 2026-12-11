"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Menu, Search, UserRound } from "lucide-react";
import { cn } from "../lib/utils";
import { SearchBox, type Suggest } from "./search-box";
import type { NavItem, NavLink, ShellLabels } from "./types";

// The menu sheet (Radix Dialog) loads on the first tap, keeping it out of the first-load JS.
const MobileMenu = dynamic(() => import("./mobile-menu"), { ssr: false });

/** Hides on scroll down, returns on scroll up (10.1 motion: 300 ms, reduced-motion safe). */
function useHideOnScroll() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const y = window.scrollY;
        if (Math.abs(y - last) > 6) {
          setHidden(y > last && y > 160);
          last = y;
        }
        ticking = false;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return hidden;
}

function Mega({ item, open, onClose }: { item: NavItem; open: boolean; onClose: () => void }) {
  const m = item.mega!;
  return (
    <div
      role="region"
      aria-label={m.title}
      hidden={!open}
      className="absolute inset-x-0 top-full border-t border-line bg-white shadow-[0_24px_48px_-24px_rgba(1,28,54,0.35)]"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="page grid grid-cols-[320px_minmax(0,1fr)] gap-10 py-8">
        <div className="relative overflow-hidden rounded-panel bg-navy-hero">
          {m.photo ? <Image src={m.photo.src} alt={m.photo.alt} fill sizes="320px" className="object-cover opacity-60" /> : null}
          <div className="relative flex h-full min-h-56 flex-col justify-end bg-gradient-to-t from-navy-hero/90 to-transparent p-6 text-white">
            <p className="text-h3 font-bold">{m.title}</p>
            <p className="mt-2 text-small text-white/85">{m.blurb}</p>
            {m.cta ? (
              <Link prefetch={false} href={m.cta.href} onClick={onClose} className="mt-4 inline-flex h-11 w-fit items-center rounded-base bg-white px-4 text-small font-semibold text-navy hover:bg-soft">
                {m.cta.label}
              </Link>
            ) : null}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-8">
          {m.groups.map((g) => (
            <div key={g.title} className="min-w-0">
              <p className="border-b border-line pb-2 text-small font-semibold uppercase tracking-wide text-muted-foreground">{g.title}</p>
              <ul className="mt-3 space-y-1">
                {g.links.map((l) => (
                  <li key={l.href}>
                    <Link prefetch={false} href={l.href} onClick={onClose} target={l.external ? "_blank" : undefined} className="block truncate rounded-base py-1.5 text-body text-ink hover:text-navy hover:underline underline-offset-4">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const LOGO = "logo" as const;

export function SiteHeader({
  labels,
  nav,
  allPages,
  homeHref,
  loginHref,
  logo,
  siteName,
  suggest,
  searchHref,
  overlayPath,
}: {
  labels: ShellLabels;
  nav: NavItem[];
  allPages: { title: string; links: NavLink[] }[];
  homeHref: string;
  /** Patient login; null hides it (no patient portal yet). */
  loginHref: string | null;
  /** Unused since 2026-11-14 (the header no longer has an Emergency button; it stays in the top strip and the mobile bar). */
  emergencyHref?: string;
  logo: { src: string; width: number; height: number };
  siteName: string;
  suggest: Suggest;
  searchHref: (q: string) => string;
  /** On this page (the home page) the header sits see-through over the hero photo until the page scrolls. */
  overlayPath?: string;
}) {
  const hidden = useHideOnScroll();
  const pathname = usePathname();
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    if (!overlayPath) return;
    const on = () => setAtTop(window.scrollY < 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, [overlayPath]);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuLoaded, setMenuLoaded] = useState(false);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const open = (k: string | null) => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpenKey(k);
  };
  const closeSoon = () => {
    closeTimer.current = setTimeout(() => setOpenKey(null), 150);
  };
  useEffect(() => {
    if (hidden) setOpenKey(null);
  }, [hidden]);
  const overlay = !!overlayPath && pathname === overlayPath && atTop && !openKey && !searchOpen;
  const ink = overlay ? "text-white hover:text-white/80" : "text-ink hover:text-navy";
  const icon = overlay ? "text-white hover:bg-white/15" : "text-navy hover:bg-soft";
  // Always the logo's real colours (turning it white lost the N and torch in the shield), with no plate behind it (owner, 2026-11-16).
  const logoImg = (
    <span className="inline-flex items-center">
      <Image src={logo.src} alt="" width={logo.width} height={logo.height} priority className="h-11 w-auto" />
    </span>
  );
  // The logo goes in the middle of the menu items (e.g. Doctors, Departments | logo | Treatments, Patients).
  const half = Math.ceil(nav.length / 2);
  const navWithLogo: (NavItem | typeof LOGO)[] = [...nav.slice(0, half), LOGO, ...nav.slice(half)];

  return (
    <header
      data-testid="site-header"
      data-hidden={hidden ? "true" : "false"}
      data-overlay={overlay ? "true" : "false"}
      className={cn(
        "sticky top-0 z-40 border-b transition-[transform,background-color,border-color] duration-300 ease-brand",
        // bg-origin-border: the fade must span the 1px clear border too, or its dark top repeats there as a black line (bug-2.png).
        overlay ? "border-transparent bg-gradient-to-b from-black/45 to-transparent bg-origin-border bg-no-repeat" : "border-line bg-white/95 backdrop-blur",
        hidden && "-translate-y-full",
      )}
      onMouseLeave={closeSoon}
    >
      {/* Three columns: empty | menu with the logo in its middle (centred on the page) | icons. Below xl the logo sits left. */}
      <div className="page grid h-[72px] grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4">
        <Link prefetch={false} href={homeHref} className="flex shrink-0 items-center xl:hidden" aria-label={siteName}>
          {logoImg}
        </Link>
        <span className="hidden xl:block" aria-hidden />

        <nav aria-label="Main" className="hidden items-center xl:flex">
          <ul className="flex items-center gap-2">
            {navWithLogo.map((n) =>
              n === LOGO ? (
                <li key="logo" className="px-6">
                  <Link prefetch={false} href={homeHref} className="flex items-center" aria-label={siteName} data-testid="header-logo">
                    {logoImg}
                  </Link>
                </li>
              ) : n.mega ? (
                <li key={n.key} onMouseEnter={() => open(n.key)}>
                  <button
                    type="button"
                    aria-expanded={openKey === n.key}
                    onClick={() => open(openKey === n.key ? null : n.key)}
                    className={cn("inline-flex h-[72px] items-center gap-1 whitespace-nowrap px-2.5 text-body font-medium", ink, openKey === n.key && "text-navy shadow-[inset_0_-3px_0_var(--color-navy)]")}
                  >
                    {n.label}
                    <ChevronDown className="size-4" aria-hidden />
                  </button>
                  {/* Rendered only while open: keeps ~60 links and photos out of every page's DOM and hydration. */}
                  {openKey === n.key ? <Mega item={n} open onClose={() => setOpenKey(null)} /> : null}
                </li>
              ) : (
                <li key={n.key} onMouseEnter={() => open(null)}>
                  <Link prefetch={false} href={n.href} target={n.external ? "_blank" : undefined} className={cn("inline-flex h-[72px] items-center whitespace-nowrap px-2.5 text-body font-medium", ink)}>
                    {n.label}
                  </Link>
                </li>
              ),
            )}
          </ul>
        </nav>

        <div className="col-start-3 flex shrink-0 items-center justify-end gap-2">
          <button
            type="button"
            aria-label={labels.search}
            aria-expanded={searchOpen}
            aria-controls="header-search"
            onClick={() => setSearchOpen((o) => !o)}
            className={cn("hidden size-11 items-center justify-center rounded-base md:inline-flex", icon, searchOpen && "bg-soft")}
          >
            <Search className="size-5" aria-hidden />
          </button>
          {loginHref ? (
            <Link prefetch={false} href={loginHref} aria-label={labels.patientLogin} className={cn("hidden size-11 items-center justify-center rounded-base md:inline-flex", icon)}>
              <UserRound className="size-5" aria-hidden />
            </Link>
          ) : null}
          <button
            type="button"
            aria-label={labels.menu}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            data-testid="menu-button"
            onClick={() => {
              setMenuLoaded(true);
              setMenuOpen(true);
            }}
            className={cn("inline-flex size-12 items-center justify-center rounded-base xl:hidden", icon)}
          >
            <Menu className="size-6" aria-hidden />
          </button>
          {menuLoaded ? <MobileMenu open={menuOpen} onOpenChange={setMenuOpen} title={labels.allPages} searchLabel={labels.search} suggest={suggest} searchHref={searchHref} allPages={allPages} /> : null}
        </div>
      </div>
      <div id="header-search" hidden={!searchOpen} className="border-b border-line bg-white">
        <div className="page flex items-center gap-3 py-3">
          <div className="flex-1 [&>div]:lg:w-full">
            <SearchBox label={labels.search} suggest={suggest} searchHref={searchHref} />
          </div>
        </div>
      </div>
    </header>
  );
}
