//Toink © 2026 — Original Creator: Toink — All Rights Reserved — Proof of Ownership of gerald jay abiera
/* R1 Loyalty Station PWA — Service Worker
 * Bump CACHE_VERSION for each release to retire this app's previous cache.
 */
const CACHE_VERSION = 'v1';
const CACHE_NAME = `r1-loyalty-${CACHE_VERSION}`;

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
// HTML/nav and CSS/JS → network-first, cached fallback only when offline.
// Other assets → cache-first, network fallback.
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
      (async () => {
        try {
          const response = await fetch(request, { cache: 'no-store' });
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          return (await cache.match(request)) ?? (await cache.match('/mobile/index.html'));
        }
      })()
    );
    return;
  }

  // CSS and JavaScript: network-first; use the cached copy only when offline.
  if (
    request.destination === 'style' ||
    request.destination === 'script' ||
    /\.(?:css|js|mjs)$/i.test(requestUrl.pathname)
  ) {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request, { cache: 'no-cache' });
          if (response.ok && requestUrl.origin === self.location.origin) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(request, response.clone());
          }
          return response;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const cached = await cache.match(request);
          if (cached) return cached;
          throw new Error(`No network or cached copy for ${request.url}`);
        }
      })()
    );
    return;
  }

  // Other static assets: cache-first, fall back to network (and cache the result).
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && requestUrl.origin === self.location.origin) {
        await cache.put(request, response.clone());
      }
      return response;
    })()
  );
});
