"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BOOK_EVENT, type BookDetail } from "@nmh/ui/shell/types";
import { POPUP_FLAG } from "./popup-flag";

// The dialog (Radix, the form, the steps) is loaded only when it is needed: a Book button or the
// one-time 15 s popup. It stays out of the first-load JS budget (10.4: home page < 180 KB gz).
const BookingDialog = dynamic(() => import("./booking-dialog").then((m) => m.BookingDialog), { ssr: false });
const AUTO_OPEN_MS = 15_000;

const seen = () => {
  try {
    return localStorage.getItem(POPUP_FLAG);
  } catch {
    return "blocked";
  }
};

/** Never auto-open over an urgent task or a booking already in progress. */
const NO_POPUP = /^\/(te|en)\/(emergency|ambulance|book|queue)(\/|$)/;

export function BookingHost({ locale, messages }: { locale: string; messages: Record<string, unknown> }) {
  const [req, setReq] = useState<{ detail: BookDetail; auto: boolean; n: number } | null>(null);
  const path = usePathname() ?? "";
  const quiet = NO_POPUP.test(path);
  useEffect(() => {
    const onBook = (e: Event) => setReq((r) => ({ detail: (e as CustomEvent<BookDetail>).detail ?? {}, auto: false, n: (r?.n ?? 0) + 1 }));
    window.addEventListener(BOOK_EVENT, onBook);
    return () => window.removeEventListener(BOOK_EVENT, onBook);
  }, []);
  useEffect(() => {
    // The 15 s clock restarts on each page; it never runs on emergency/ambulance/book/queue pages.
    if (quiet || seen()) return;
    const timer = setTimeout(() => {
      if (!seen() && !NO_POPUP.test(window.location.pathname) && !document.querySelector("[role=dialog]")) setReq((r) => r ?? { detail: {}, auto: true, n: 1 });
    }, AUTO_OPEN_MS);
    return () => clearTimeout(timer);
  }, [quiet, path]);
  return req ? <BookingDialog request={req} locale={locale} messages={messages} /> : null;
}
