"use client";

/**
 * The signed-in admin frame: floating sidebar (desktop) or slide-in drawer (phones and tablets),
 * the floating top bar, the Ctrl+K palette, and the access check for the current page.
 * Not signed in -> /admin/login (with ?next=). A section the role cannot open shows "No access".
 */
import Drawer from "@mui/material/Drawer";
import { usePathname, useRouter } from "next/navigation";
import { Lock, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "../auth";
import { ButtonLink, SolidPanel } from "../components/glass";
import { ALL_ITEMS, canSee, EXTRA_PAGES, itemForPath, landingFor, visibleNav } from "../nav";
import { CommandPalette } from "./command-palette";
import { Brand, NavList, Sidebar } from "./sidebar";
import { TopBar } from "./topbar";
import { BadgesContext, useBadges } from "./use-badges";

const STORE = "nmh_admin_sidebar_collapsed";
const readCollapsed = () => {
  try {
    return localStorage.getItem(STORE) === "1";
  } catch {
    return false;
  }
};

export function Shell({ children }: { children: ReactNode }) {
  const { me, perms, signOut } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || "/";
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);

  useEffect(() => setCollapsed(readCollapsed()), []);
  const toggle = useCallback(() => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(STORE, c ? "0" : "1");
      } catch {
        /* private mode: not remembered */
      }
      return !c;
    });
  }, []);

  useEffect(() => {
    if (me === null) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [me, pathname, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const groups = useMemo(() => visibleNav(perms), [perms]);
  const pages = useMemo(() => [...groups.flatMap((g) => g.items), ...EXTRA_PAGES.filter((p) => canSee(p, perms))], [groups, perms]);
  const counts = useBadges(!!me);

  if (!me) {
    return (
      <div className="flex min-h-screen items-center justify-center" aria-busy="true">
        <p className="glass rounded-full px-5 py-3 text-[15px] font-medium text-ink">Loading the admin panel…</p>
      </div>
    );
  }

  const item = itemForPath(pathname);
  const allowed = !item || canSee(item, perms);
  const pad = collapsed ? 76 + 32 : 262 + 32;
  const alertItems = ALL_ITEMS.filter((i) => i.badge && canSee(i, perms));

  return (
    <div className="min-h-screen" style={{ ["--rail" as string]: `${pad}px` }}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-3 focus:text-navy">
        Skip to main content
      </a>
      <Sidebar groups={groups} counts={counts} collapsed={collapsed} onToggle={toggle} activeHref={pathname} />
      <Drawer
        open={drawer}
        onClose={() => setDrawer(false)}
        slotProps={{ paper: { className: "sidebar-rail no-scrollbar overflow-hidden", sx: { width: 290, maxWidth: "88vw", m: 1.5, height: "calc(100% - 24px)", borderRadius: "28px", backgroundColor: "transparent", boxShadow: "0 20px 50px rgba(2,40,80,.35)" }, "data-testid": "mobile-drawer" } as object }}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between pr-3">
            <Brand collapsed={false} />
            <button type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="on-dark mt-4 inline-flex size-11 items-center justify-center rounded-full text-white hover:bg-white/10">
              <X className="size-5" aria-hidden />
            </button>
          </div>
          <div className="mt-2 flex min-h-0 flex-1 flex-col">
            <NavList groups={groups} counts={counts} collapsed={false} activeHref={pathname} onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      </Drawer>
      <div className="px-4 pb-10 transition-[padding] duration-300 lg:pl-[var(--rail)] lg:pr-6">
        <TopBar
          name={me.displayName}
          roles={me.roles}
          counts={counts}
          alertItems={alertItems}
          onMenu={() => setDrawer(true)}
          onSearch={() => setPalette(true)}
          onSignOut={() => void signOut().then(() => router.replace("/login"))}
        />
        <main id="main" tabIndex={-1} className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 outline-none">
          {allowed ? (
            <BadgesContext.Provider value={counts}>{children}</BadgesContext.Provider>
          ) : (
            <SolidPanel className="mx-auto w-full max-w-xl text-center" labelledBy="no-access">
              <Lock className="mx-auto size-8 text-navy" aria-hidden />
              <h1 id="no-access" className="mt-3 text-xl font-bold text-ink">
                You don&apos;t have access to {item?.label}
              </h1>
              <p className="mt-2 text-[15px] text-muted">Your role does not include this section. Ask a Super Admin if you need it.</p>
              <ButtonLink href={landingFor(me.roles)} variant="secondary" className="mt-5">
                Go to my start page
              </ButtonLink>
            </SolidPanel>
          )}
        </main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} pages={pages} />
    </div>
  );
}
