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

// ── Fetch: network-first for API; cache-first for everything else ─────────────
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Always go to the network for API calls — never serve stale data.
  if (request.url.includes('/api/')) {
    event.respondWith(fetch(request));
    return;
  }

  // For the app shell: try cache first, fall back to network.
  event.respondWith(
    caches.match(request).then((cached) => cached ?? fetch(request))
  );
});
