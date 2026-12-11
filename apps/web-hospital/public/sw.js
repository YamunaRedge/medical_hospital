/* global self, caches */
/*
 * Offline fallback only (BUILD_PROMPT 10.4): the offline pages are cached at install, and a page
 * navigation that fails (no network) gets the offline page in its language. Nothing else is
 * cached, so the site never shows stale timings, prices or reports.
 */
const CACHE = "nmh-offline-v1";
const PAGES = ["/te/offline", "/en/offline"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PAGES)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  // Online, the browser loads pages itself (a worker's re-fetch is not a "document" request, so the
  // server would not remember the chosen language). Only an offline navigation gets the fallback.
  if (e.request.mode !== "navigate" || self.navigator.onLine) return;
  e.respondWith(
    fetch(e.request).catch(async () => {
      const lang = new URL(e.request.url).pathname.startsWith("/en") ? "en" : "te";
      return (await caches.match(`/${lang}/offline`)) || Response.error();
    }),
  );
});
