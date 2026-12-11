/**
 * Poster pop-up settings: the ONE place to change how often it shows and where it never shows.
 * The posters themselves are banners with placement `POSTER_POPUP.placement` (admin portal; MOCK set in
 * packages/db/seed/posters.ts).
 */
export const POSTER_POPUP = {
  /** Seconds of the tab being visible before each poster (the first one too). The production value is 180 (3 minutes);
   *  a test build may lower it with NEXT_PUBLIC_POSTER_INTERVAL_SEC (e.g. 5) without editing this file. */
  intervalSec: Number(process.env.NEXT_PUBLIC_POSTER_INTERVAL_SEC) || 180,
  /** Which banners are posters. */
  placement: "popup.poster",
  /** Typing in any form this recently (seconds) postpones the poster. */
  quietAfterTypingSec: 30,
  /**
   * Never on these pages (after /te or /en): booking, tests, payment, reports and every page that signs
   * in with a code (OTP), plus the urgent pages (emergency, ambulance, queue).
   */
  blockedPaths: [
    /^\/(te|en)\/(book|book-test|packages\/[^/]+\/book)(\/|$)/,
    /^\/(te|en)\/(reports|lab-reports|pay-bill|track-booking|data-request|feedback)(\/|$)/,
    /^\/(te|en)\/pharmacy\/(cart|checkout|orders)(\/|$)/,
    /^\/(te|en)\/(careers|camps)\/[^/]+/, // application and camp registration forms
    /^\/(te|en)\/(emergency|ambulance|queue)(\/|$)/,
  ] as RegExp[],
} as const;
