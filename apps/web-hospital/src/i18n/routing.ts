import { defineRouting } from "next-intl/routing";

/** Telugu is the default; English is the toggle. Every page lives under /te/... and /en/... */
export const routing = defineRouting({
  locales: ["te", "en"],
  defaultLocale: "te",
  localePrefix: "always",
  localeCookie: { name: "nmh_locale", maxAge: 60 * 60 * 24 * 365 },
});

export type Locale = (typeof routing.locales)[number];
