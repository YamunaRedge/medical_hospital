import { NextResponse, type NextRequest } from "next/server";
import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

const intl = createMiddleware(routing);
const LOCALE = /^\/(te|en)(?=\/|$)/;

/**
 * Locale routing (next-intl), plus:
 *  - first visit: "/" with no remembered language opens the language chooser once (BUILD_PROMPT 5,
 *    item 11); any page visit stores the language (nmh_locale), so later visits go straight to it;
 *  - maintenance: with MAINTENANCE_MODE=on every page shows the maintenance page (HTTP 503,
 *    Retry-After) while /v1 (API proxy), files and the maintenance page itself keep working.
 * /v1 and files are not matched at all (see config).
 */
export default function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (process.env.MAINTENANCE_MODE === "on" && !/^\/(te|en)\/maintenance$/.test(pathname)) {
    const locale = LOCALE.exec(pathname)?.[1] ?? routing.defaultLocale;
    const res = NextResponse.rewrite(new URL(`/${locale}/maintenance`, req.url), { status: 503 });
    res.headers.set("Retry-After", "1800");
    return res;
  }
  // Crawlers never keep cookies: they go straight to the Telugu home page (the chooser is noindex).
  if (pathname === "/" && !req.cookies.has(COOKIE) && !BOT.test(req.headers.get("user-agent") ?? "")) {
    return NextResponse.redirect(new URL(`/${routing.defaultLocale}/language`, req.url));
  }
  const res = intl(req);
  // next-intl stores the language only when it differs from the browser's Accept-Language, so an
  // English browser that picks English would see the chooser again. Remember the language of the
  // last page opened (document requests only, never prefetches).
  const locale = LOCALE.exec(pathname)?.[1];
  const dest = req.headers.get("sec-fetch-dest");
  if (locale && req.cookies.get(COOKIE)?.value !== locale && (dest === null || dest === "document")) res.cookies.set(COOKIE, locale, { path: "/", maxAge: COOKIE_MAX_AGE, sameSite: "lax" });
  return res;
}

const COOKIE = typeof routing.localeCookie === "object" && routing.localeCookie.name ? routing.localeCookie.name : "NEXT_LOCALE";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
const BOT = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|whatsapp|lighthouse/i;

export const config = {
  matcher: ["/((?!api|v1|_next|_vercel|.*\\..*).*)"],
};
