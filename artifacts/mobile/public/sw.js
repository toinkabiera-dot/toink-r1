//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/* R1 Loyalty Station PWA — Service Worker
 * __CACHE_VERSION__ is replaced at build/dev time by the Vite plugin.
 */
const CACHE_VERSION = '__CACHE_VERSION__';
const CACHE_NAME = `r1-loyalty-v${CACHE_VERSION}`;

// ── Install: pre-cache the app shell, then activate immediately ──────────────
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll([
        '/mobile/',
        '/mobile/index.html',
        '/mobile/manifest.json',
      ])
    )
  );
  // Skip the waiting phase so this SW becomes active right away.
  self.skipWaiting();
});

// ── Activate: delete every old cache, then claim all open tabs ───────────────
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith('r1-loyalty-') && k !== CACHE_NAME)
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

// ── Fetch strategies ──────────────────────────────────────────────────────────
// API      → network only (never serve stale data)
// HTML/nav → network-first, cache fallback (fresh shell after each deploy,
//            cached shell only when offline)
// assets   → cache-first, network fallback (hashed filenames = safe to cache)
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const requestUrl = new URL(request.url);

  // Version probes must bypass this worker's asset cache and must not create
  // a timestamped cache entry. The page uses the result to detect new builds.
  if (requestUrl.searchParams.has('__r1_version_check')) {
    event.respondWith(fetch(request, { cache: 'no-store' }));
    return;
  }

  // Always go to the network for API calls — never serve stale data.
  if (request.url.includes('/api/')) {
    event.respondWith(fetch(request));
    return;
  }

  // Navigations / HTML: network-first so a new deploy is picked up immediately.
  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          return res;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached ?? caches.match('/mobile/index.html'))
        )
    );
    return;
  }

  // Static assets: cache-first, fall back to network (and cache the result).
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ??
        fetch(request).then((res) => {
          if (res.ok && request.url.startsWith(self.location.origin)) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        })
    )
  );
});
