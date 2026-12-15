"use client";

/**
 * Floating sidebar rail (desktop, 1024 px and up) and the same list inside the mobile/tablet drawer.
 * Collapsed 76 px (icons, tooltip on hover or focus) / expanded 262 px (icon, label, count badge);
 * the choice is remembered. Arrow keys, Home and End move between items.
 */
import Tooltip from "@mui/material/Tooltip";
import Image from "next/image";
import Link from "next/link";
import { ChevronsLeft, ChevronsRight } from "lucide-react";
import type { KeyboardEvent } from "react";
import type { BadgeKey, NavGroup } from "../nav";
import { cx } from "../components/glass";

type Counts = Partial<Record<BadgeKey, number>>;

const TOOLTIP_SX = { bgcolor: "#0a2540", fontSize: 13, fontWeight: 600, borderRadius: "999px", px: 1.5, py: 0.75, "& .MuiTooltip-arrow": { color: "#0a2540" } };

function onArrows(e: KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
  const items = [...e.currentTarget.querySelectorAll<HTMLAnchorElement>("a[data-nav-item]")];
  const i = items.indexOf(document.activeElement as HTMLAnchorElement);
  if (i < 0) return;
  e.preventDefault();
  const next = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
  items[next]?.focus();
}

export function NavList({ groups, counts, collapsed, activeHref, onNavigate }: { groups: NavGroup[]; counts: Counts; collapsed: boolean; activeHref: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Admin sections" onKeyDown={onArrows} className="no-scrollbar on-dark min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-contain px-3 pb-2 pt-1">
      {groups.map((g) => (
        <div key={g.key} className="mt-2 first:mt-1">
          {g.label ? (
            collapsed ? (
              <div className="mx-3 my-3 h-px bg-white/20" role="separator" aria-label={g.label} />
            ) : (
              <p className="px-3 pb-1 pt-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/85">{g.label}</p>
            )
          ) : null}
          <ul className="grid gap-0.5">
            {g.items.map((item) => {
              const active = item.href === "/" ? activeHref === "/" : activeHref === item.href || activeHref.startsWith(`${item.href}/`);
              const n = item.badge ? counts[item.badge] : undefined;
              const Icon = item.icon;
              const spoken = n ? `${item.label} (${n} need action)` : item.label;
              const link = (
                  <Link
                    prefetch={false}
                    href={item.href}
                    data-nav-item
                    aria-current={active ? "page" : undefined}
                    aria-label={collapsed ? spoken : undefined}
                    onClick={onNavigate}
                    className={cx(
                      "relative flex h-10 items-center gap-3 rounded-full text-[15px] font-medium text-white transition-colors hover:bg-white/10",
                      collapsed ? "w-11 justify-center" : "w-full px-3.5",
                      active && "bg-white/[.18] text-white shadow-[0_0_22px_rgba(255,255,255,.22),inset_0_1px_0_rgba(255,255,255,.35)] ring-1 ring-white/45",
                    )}
                  >
                    <Icon className="size-5 shrink-0" aria-hidden />
                    {collapsed ? null : <span className="min-w-0 flex-1 truncate">{item.label}</span>}
                    {n ? (
                      collapsed ? (
                        <span aria-hidden className="absolute -right-1 -top-1 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red px-1 text-[11px] font-bold text-white ring-2 ring-[#0a2540]">
                          {n > 99 ? "99+" : n}
                        </span>
                      ) : (
                        <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-red px-1.5 text-xs font-bold text-white" data-testid={`badge-${item.badge}`}>
                          {n > 99 ? "99+" : n}
                          <span className="sr-only"> need action</span>
                        </span>
                      )
                    ) : null}
                  </Link>
              );
              return (
                <li key={item.key} className={cx("relative flex", collapsed && "justify-center")}>
                  {collapsed ? (
                    // Rendered in a portal, so the scrolling rail never clips it; shows on hover and keyboard focus.
                    <Tooltip title={spoken} placement="right" arrow slotProps={{ tooltip: { sx: TOOLTIP_SX, "data-testid": "nav-tooltip" } as object }}>
                      {link}
                    </Tooltip>
                  ) : (
                    link
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function Brand({ collapsed }: { collapsed: boolean }) {
  return (
    <Link prefetch={false} href="/" aria-label="Narayana Hospital admin: overview" className="on-dark mx-3 mt-3 flex shrink-0 items-center gap-3">
      <span className={cx("flex h-11 shrink-0 items-center overflow-hidden rounded-[14px] bg-white", collapsed ? "w-11 justify-center" : "w-auto px-1.5")}>
        {/* Collapsed: only the shield (the left quarter of the logo) shows. */}
        <span className={cx("block overflow-hidden", collapsed && "w-[25px]")}>
          <Image src="/admin/logo.png" alt="" width={380} height={123} priority className="h-8 w-auto max-w-none" />
        </span>
      </span>
      {collapsed ? null : <span className="text-[13px] font-semibold uppercase tracking-[0.14em] text-white/90">Admin</span>}
    </Link>
  );
}

export function Sidebar({ groups, counts, collapsed, onToggle, activeHref }: { groups: NavGroup[]; counts: Counts; collapsed: boolean; onToggle: () => void; activeHref: string }) {
  return (
    <aside
      className="sidebar-rail fixed left-4 top-3 z-30 hidden h-[calc(100dvh-24px)] flex-col overflow-hidden rounded-[28px] shadow-[0_20px_50px_rgba(2,40,80,.35)] ring-1 ring-white/15 transition-[width] duration-300 lg:flex"
      style={{ width: collapsed ? 76 : 262 }}
      data-testid="sidebar"
      data-collapsed={collapsed ? "true" : "false"}
    >
      <Brand collapsed={collapsed} />
      <div className="mt-2 flex min-h-0 flex-1 flex-col">
        <NavList groups={groups} counts={counts} collapsed={collapsed} activeHref={activeHref} />
      </div>
      <div className="on-dark shrink-0 border-t border-white/15 p-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={!collapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={cx("flex h-10 items-center gap-3 rounded-full text-[15px] font-medium text-white hover:bg-white/10", collapsed ? "w-11 justify-center" : "w-full px-3.5")}
          data-testid="sidebar-toggle"
        >
          {collapsed ? <ChevronsRight className="size-5" aria-hidden /> : <ChevronsLeft className="size-5" aria-hidden />}
          {collapsed ? null : <span>Collapse</span>}
        </button>
      </div>
    </aside>
  );
}
