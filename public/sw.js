/*
 * Cashcast service worker: keeps the app opening offline.
 *
 *   • Only this site's own GET requests are touched. /api/* (PayPal sandbox, Copilot) always goes
 *     to the network and is never cached.
 *   • Pages: network first, falling back to the last copy of "/" when offline.
 *   • /_next/static/* (content-hashed): cache first.
 *   • Icons, manifest and other files: served from cache, refreshed in the background.
 *
 * User data lives in localStorage, never here. Bump VERSION to drop old caches.
 */
const VERSION = "cashcast-v1";
const SHELL = ["/", "/privacy", "/manifest.webmanifest", "/icon.svg"];

self.addEventListener("install", (e) => {
  e.waitUntil(
    caches
      .open(VERSION)
      .then((c) => c.addAll(SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const stash = (key, copy) => caches.open(VERSION).then((c) => c.put(key, copy));

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Keep a clean copy of the page (never one with ?paypal=…&token=… in it).
          if (res.ok && !url.search) stash(url.pathname, res.clone());
          return res;
        })
        .catch(() => caches.match(url.pathname).then((hit) => hit || caches.match("/"))),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) stash(req, res.clone());
            return res;
          }),
      ),
    );
    return;
  }

  e.respondWith(
    caches.match(req).then((hit) => {
      const fresh = fetch(req)
        .then((res) => {
          if (res.ok) stash(req, res.clone());
          return res;
        })
        .catch(() => hit);
      return hit || fresh;
    }),
  );
});
