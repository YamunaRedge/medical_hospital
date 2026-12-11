/**
 * Every static public page (BUILD_PROMPT 5), without the locale prefix. The sitemap, the route
 * inventory and the link checker all read this list, so a page added here is checked everywhere.
 * Dynamic pages (doctors, departments, services, packages, tests, medicines, jobs, camps, schemes)
 * are added from the API by the sitemap.
 */
/**
 * Careers is not part of Phase 1 (owner, 2026-11-15): its pages answer 404 and it is left out of the
 * route list and the sitemap until it is finished. Turn this on to bring it back everywhere.
 */
export const CAREERS_LIVE = false;

export const STATIC_ROUTES = [
  "",
  // core (M5)
  "/doctors",
  "/departments",
  "/services",
  "/packages",
  "/book",
  "/opd-today",
  "/queue",
  "/emergency",
  "/ambulance",
  // daily use
  "/lab-reports",
  "/reports",
  "/virtual-tour",
  "/a-z",
  "/patient-guide",
  "/legal",
  "/pay-bill",
  "/track-booking",
  // patient information
  "/insurance",
  "/arogya-sri",
  "/arogya-sri/eligibility",
  "/schemes",
  "/cost-estimates",
  "/first-visit",
  "/admission-discharge",
  "/visitors",
  "/outstation",
  "/blood-bank",
  "/camps",
  "/patient-rights",
  "/feedback",
  "/faqs",
  // about and trust
  "/about",
  "/leadership",
  "/vision-mission",
  "/accreditations",
  "/infrastructure",
  "/gallery",
  "/patient-stories",
  ...(CAREERS_LIVE ? (["/careers"] as const) : []),
  "/contact",
  "/referring-doctors",
  // legal and system
  "/privacy",
  "/terms",
  "/disclaimer",
  "/consent-notice",
  "/data-request",
  "/accessibility",
  "/search",
  "/offline",
  "/maintenance",
  "/language",
  // stores
  "/book-test",
  "/book-test/cart",
  "/book-test/checkout",
  "/book-test/orders",
  "/pharmacy",
  "/pharmacy/cart",
  "/pharmacy/checkout",
  "/pharmacy/orders",
] as const;

/** Pages that are not for search engines (personal or system pages). */
export const NOINDEX = new Set<string>(["/search", "/offline", "/maintenance", "/language", "/book-test/cart", "/book-test/checkout", "/book-test/orders", "/pharmacy/cart", "/pharmacy/checkout", "/pharmacy/orders"]);
