/** localStorage flag: once the popup has auto-opened (and so was closed or submitted), it never auto-opens again. */
export const POPUP_FLAG = "nmh_booking_popup_v1";

export const popupFlag = {
  get: (): string | null => {
    try {
      return localStorage.getItem(POPUP_FLAG);
    } catch {
      return "blocked"; // storage blocked: never nag
    }
  },
  set: (v: "shown" | "closed" | "submitted") => {
    try {
      localStorage.setItem(POPUP_FLAG, v);
    } catch {
      /* ignore */
    }
  },
};
