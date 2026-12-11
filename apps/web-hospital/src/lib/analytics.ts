/**
 * GA4 event layer (BUILD_PROMPT 11): consent-aware and without personal data. Events are only
 * sent when NEXT_PUBLIC_GA_ID is set AND the visitor accepted analytics (nmh_consent=analytics).
 * Without both, calls are no-ops (tests read window.__nmhEvents in development).
 */
export type EventName =
  | "call_click"
  | "whatsapp_click"
  | "directions_click"
  | "book_open"
  | "book_submit"
  | "popup_shown"
  | "popup_closed"
  | "test_order"
  | "pharmacy_order"
  | "language_switch";

type Params = Record<string, string | number | boolean>;

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    __nmhEvents?: { name: EventName; params: Params }[];
  }
}

const consented = () => {
  try {
    return document.cookie.split("; ").includes("nmh_consent=analytics");
  } catch {
    return false;
  }
};

export function track(name: EventName, params: Params = {}): void {
  if (typeof window === "undefined") return;
  if (process.env.NODE_ENV !== "production") (window.__nmhEvents ??= []).push({ name, params });
  if (process.env.NEXT_PUBLIC_GA_ID && window.gtag && consented()) window.gtag("event", name, params);
}
