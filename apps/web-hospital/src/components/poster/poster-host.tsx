"use client";

import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { openBooking } from "@nmh/ui/shell/types";
import { POSTER_POPUP } from "@/config/poster-popup";
import type { Media } from "@/lib/types";

// The dialog (Radix) loads only when a poster is due, keeping it out of every page's first load.
const PosterDialog = dynamic(() => import("./poster-dialog"), { ssr: false });

export type Poster = { id: string; titleEn: string; titleTe: string; bodyEn: string | null; bodyTe: string | null; ctaLabelEn: string | null; ctaLabelTe: string | null; ctaHref: string | null; media: Media | null };

const LAST = "nmh_poster_last";
const store = {
  get: () => {
    try {
      return sessionStorage.getItem(LAST);
    } catch {
      return null;
    }
  },
  set: (id: string) => {
    try {
      sessionStorage.setItem(LAST, id);
    } catch {
      /* ignore */
    }
  },
};
const api = async <T,>(path: string): Promise<T> => {
  const r = await fetch(path, { headers: { "x-nmh-portal": "web_hospital" } });
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()) as T;
};

/**
 * Shows a marketing poster after every `intervalSec` seconds of the tab being VISIBLE (the clock stops
 * while the tab is hidden, and restarts after each poster is closed); never on load. It waits, without
 * losing its turn, while the page is blocked (booking, tests, payment, reports, sign-in, urgent pages),
 * while any dialog or menu is open, or while the visitor is typing in a form. Posters rotate in order and
 * the same one never shows twice in a row (also across page loads in this tab).
 */
export function PosterHost({ locale, closeLabel }: { locale: string; closeLabel: string }) {
  const path = usePathname();
  const router = useRouter();
  const pathRef = useRef(path);
  useEffect(() => {
    pathRef.current = path;
  }, [path]);
  const [poster, setPoster] = useState<Poster | null>(null);
  const posters = useRef<Poster[] | null>(null);
  const popup = useRef<{ intervalSec: number; enabled: boolean }>({ intervalSec: POSTER_POPUP.intervalSec, enabled: true });
  const elapsed = useRef(0);
  const typedAt = useRef(0);
  const busy = useRef(false);
  // What had focus before the poster opened; it gets focus back however the poster closes (Esc, X,
  // backdrop click or the button). Restored after the click finishes, so a backdrop click cannot steal it.
  const before = useRef<HTMLElement | null>(null);
  const close = useCallback(() => {
    setPoster(null);
    const el = before.current;
    setTimeout(() => {
      if (el?.isConnected && !document.querySelector('[role="dialog"]')) el.focus();
    }, 0);
  }, []);

  useEffect(() => {
    const onInput = (e: Event) => {
      if ((e.target as HTMLElement | null)?.closest?.("form, input, textarea, select")) typedAt.current = Date.now();
    };
    window.addEventListener("input", onInput, true);
    return () => window.removeEventListener("input", onInput, true);
  }, []);

  const blocked = useCallback(() => {
    if (POSTER_POPUP.blockedPaths.some((re) => re.test(pathRef.current))) return true;
    if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return true;
    const a = document.activeElement;
    if (a && a.matches("input, textarea, select, [contenteditable=true]")) return true;
    return Date.now() - typedAt.current < POSTER_POPUP.quietAfterTypingSec * 1000;
  }, []);

  useEffect(() => {
    let live = true;
    void api<{ items: Poster[]; carousel: { intervalMs?: number; popupEnabled?: boolean } }>(`/v1/public/banners?placement=${encodeURIComponent(POSTER_POPUP.placement)}`)
      .then((result) => {
        if (!live) return;
        posters.current = result.items;
        popup.current = {
          intervalSec: result.carousel?.intervalMs ? Math.max(1, Math.ceil(result.carousel.intervalMs / 1000)) : POSTER_POPUP.intervalSec,
          enabled: result.carousel?.popupEnabled !== false,
        };
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (poster || !popup.current.enabled) return; // the clock runs only while no poster is open
    const id = setInterval(() => {
      if (document.visibilityState !== "visible" || busy.current) return;
      if (!popup.current.enabled) return;
      if (elapsed.current < popup.current.intervalSec) elapsed.current += 1;
      if (elapsed.current < popup.current.intervalSec || blocked()) return;
      busy.current = true;
      (async () => {
        posters.current ??= (await api<{ items: Poster[] }>(`/v1/public/banners?placement=${encodeURIComponent(POSTER_POPUP.placement)}`)).items;
        const list = posters.current;
        if (!list.length || blocked()) return;
        const last = list.findIndex((p) => p.id === store.get());
        const next = list[(last + 1) % list.length]!; // in order; never the same twice in a row (2+ posters)
        store.set(next.id);
        elapsed.current = 0;
        before.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setPoster(next);
      })()
        .catch(() => {
          elapsed.current = 0; // API down: try again a full interval later
        })
        .finally(() => {
          busy.current = false;
        });
    }, 1000);
    return () => clearInterval(id);
  }, [poster, blocked]);

  const onCta = useCallback(
    async (p: Poster) => {
      close();
      const [kind, dept] = (p.ctaHref ?? "").split(":");
      if (kind === "book_test") return router.push(`/${locale}/book-test`);
      if (kind === "book_appointment") {
        if (!dept) return openBooking();
        // Department (and its head) chosen in the booking dialog.
        const d = await api<{ id: string; hodDoctorId: string | null }>(`/v1/public/departments/${encodeURIComponent(dept)}`).catch(() => null);
        return openBooking(d ? { departmentId: d.id, ...(d.hodDoctorId ? { doctorId: d.hodDoctorId } : {}) } : {});
      }
      if (p.ctaHref?.startsWith("/")) router.push(`/${locale}${p.ctaHref}`);
    },
    [locale, router, close],
  );

  return poster ? <PosterDialog poster={poster} locale={locale} closeLabel={closeLabel} onClose={close} onCta={(p) => void onCta(p)} /> : null;
}
