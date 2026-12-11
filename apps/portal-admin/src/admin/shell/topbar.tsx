"use client";

/**
 * Floating glass top bar: menu (phones and tablets), search / command palette (Ctrl+K), today's date,
 * the notification bell (items needing action, from the sidebar counts) and the account menu.
 */
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import Link from "next/link";
import { Bell, CalendarDays, LogOut, Menu as MenuIcon, Search } from "lucide-react";
import { useState } from "react";
import type { BadgeKey, NavItem } from "../nav";
import { ROLE_LABELS } from "../nav";

const today = () => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", year: "numeric" }).format(new Date());

export function TopBar({
  name,
  roles,
  counts,
  alertItems,
  onMenu,
  onSearch,
  onSignOut,
}: {
  name: string;
  roles: string[];
  counts: Partial<Record<BadgeKey, number>>;
  alertItems: NavItem[];
  onMenu: () => void;
  onSearch: () => void;
  onSignOut: () => void;
}) {
  const [bellEl, setBellEl] = useState<HTMLElement | null>(null);
  const [userEl, setUserEl] = useState<HTMLElement | null>(null);
  const alerts = alertItems.filter((i) => i.badge && counts[i.badge]);
  const total = alerts.reduce((s, i) => s + (counts[i.badge!] ?? 0), 0);
  const initials = name.replace(/\(.*\)/, "").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "A";
  const roleText = roles.map((r) => ROLE_LABELS[r] ?? r).join(", ");

  return (
    <header className="glass sticky top-4 z-20 flex h-16 items-center gap-2 rounded-full px-3 sm:gap-3 sm:px-4" data-testid="topbar">
      <button type="button" onClick={onMenu} aria-label="Open menu" className="inline-flex size-11 items-center justify-center rounded-full text-navy hover:bg-navy/5 lg:hidden" data-testid="menu-button">
        <MenuIcon className="size-5" aria-hidden />
      </button>
      <button type="button" onClick={onSearch} className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full border border-[rgba(2,63,117,.14)] bg-white/80 px-4 text-left text-[15px] text-muted hover:border-navy/30 sm:max-w-md" aria-keyshortcuts="Control+K" data-testid="search-button">
        <Search className="size-4 shrink-0" aria-hidden />
        <span className="truncate">Search or jump to…</span>
        <kbd className="ml-auto hidden rounded-md border border-line bg-white px-1.5 py-0.5 text-xs font-semibold text-muted sm:inline">Ctrl K</kbd>
      </button>
      <span className="ml-auto hidden items-center gap-2 whitespace-nowrap text-[15px] font-medium text-ink md:flex" data-testid="today">
        <CalendarDays className="size-4 text-navy" aria-hidden />
        {today()}
      </span>
      <button type="button" onClick={(e) => setBellEl(e.currentTarget)} aria-label={total ? `Notifications: ${total} need action` : "Notifications"} aria-haspopup="menu" aria-expanded={!!bellEl} className="relative inline-flex size-11 shrink-0 items-center justify-center rounded-full text-navy hover:bg-navy/5" data-testid="bell">
        <Bell className="size-5" aria-hidden />
        {total ? <span aria-hidden className="absolute right-1.5 top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red px-1 text-[11px] font-bold text-white">{total > 99 ? "99+" : total}</span> : null}
      </button>
      <Menu anchorEl={bellEl} open={!!bellEl} onClose={() => setBellEl(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }} slotProps={{ paper: { sx: { width: 320, mt: 1 } }, list: { "aria-label": "Notifications" } }}>
        <li className="px-4 pb-2 pt-1 text-xs font-bold uppercase tracking-[0.12em] text-muted">Needs action</li>
        {alerts.length ? (
          alerts.map((i) => (
            <MenuItem key={i.key} component={Link} href={i.href} prefetch={false} onClick={() => setBellEl(null)} sx={{ py: 1.25 }}>
              <i.icon className="mr-3 size-4 text-navy" aria-hidden />
              <span className="flex-1 text-[15px] text-ink">{i.label}</span>
              <span className="ml-3 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-red px-1.5 text-xs font-bold text-white">{counts[i.badge!]}</span>
            </MenuItem>
          ))
        ) : (
          <li className="px-4 py-3 text-[15px] text-muted">Nothing needs action right now.</li>
        )}
      </Menu>
      <button type="button" onClick={(e) => setUserEl(e.currentTarget)} aria-label={`${initials}, account menu for ${name}`} aria-haspopup="menu" aria-expanded={!!userEl} className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-navy text-sm font-bold text-white ring-2 ring-white" data-testid="avatar">
        {initials}
      </button>
      <Menu anchorEl={userEl} open={!!userEl} onClose={() => setUserEl(null)} anchorOrigin={{ vertical: "bottom", horizontal: "right" }} transformOrigin={{ vertical: "top", horizontal: "right" }} slotProps={{ paper: { sx: { width: 260, mt: 1 } }, list: { "aria-label": "Account" } }}>
        <li className="px-4 pb-3 pt-1">
          <p className="truncate text-[15px] font-bold text-ink">{name}</p>
          <p className="truncate text-[13px] text-muted">{roleText}</p>
        </li>
        <MenuItem
          onClick={() => {
            setUserEl(null);
            onSignOut();
          }}
          sx={{ py: 1.25, color: "#c31121", fontWeight: 600 }}
          data-testid="sign-out"
        >
          <LogOut className="mr-3 size-4" aria-hidden />
          Sign out
        </MenuItem>
      </Menu>
    </header>
  );
}
