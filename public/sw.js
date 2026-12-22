const SHELL_CACHE_NAME = 'modern-ops-shell-v3';
const ASSETS_CACHE_NAME = 'modern-ops-static-assets-v3';
const OTA_CACHE_PREFIX = 'modern-ops-ota-v';

function compareCacheVersionKeys(a, b) {
  const parse = (k) =>
    k
      .slice(OTA_CACHE_PREFIX.length)
      .split(/[^0-9]+/)
      .filter(Boolean)
      .map((n) => Number.parseInt(n, 10) || 0);
  const va = parse(a);
  const vb = parse(b);
  const len = Math.max(va.length, vb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (vb[i] || 0) - (va[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

async function matchFromActiveOtaCaches(req, options) {
  const keys = await caches.keys();
  const otaKeys = keys
    .filter((k) => k.startsWith(OTA_CACHE_PREFIX))
    .sort(compareCacheVersionKeys);
  for (const key of otaKeys) {
    const cache = await caches.open(key);
    const hit = await cache.match(req, options);
    if (hit) return hit;
  }
  return null;
}

// Replaced automatically by vite.config.ts during `vite build` with all dist/ assets
self.__PRECACHE_URLS__ = ['./', './index.html', './manifest.webmanifest'];

function shouldBypassCache(url) {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;

  const host = url.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '[::1]' ||
    host.startsWith('ais-dev-')
  ) {
    return true;
  }

  // Never cache Vite dev modules or transformed source requests
  if (
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/@vite/') ||
    url.pathname.startsWith('/@id/') ||
    url.pathname.startsWith('/@fs/') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/node_modules/') ||
    url.searchParams.has('t') ||
    url.searchParams.has('import') ||
    url.searchParams.has('direct')
  ) {
    return true;
  }

  if (
    host.includes('firebaseio.com') ||
    host.includes('firebasedatabase.app') ||
    host.includes('firebaseapp.com') ||
    host.includes('identitytoolkit.googleapis.com') ||
    host.includes('securetoken.googleapis.com') ||
    host.includes('firestore.googleapis.com') ||
    host.includes('google-analytics.com')
  ) {
    return true;
  }

  // Never serve stale update manifest JSON from cache
  if (url.pathname.endsWith('/app_config.json') || url.pathname === '/app_config.json') {
    return true;
  }

  // Let raw GitHub/CDN .glb and Draco binaries flow through ModernOpsFullCacheDB (IndexedDB)
  if (
    (host.includes('githubusercontent.com') ||
      host.includes('jsdelivr.net') ||
      host.includes('gstatic.com')) &&
    !host.includes('fonts.gstatic.com')
  ) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  const urls = Array.isArray(self.__PRECACHE_URLS__) ? self.__PRECACHE_URLS__ : ['./'];
  event.waitUntil(
    caches
      .open(SHELL_CACHE_NAME)
      .then(async (cache) => {
        await Promise.allSettled(
          urls.map(async (rawUrl) => {
            try {
              const req = new Request(rawUrl, { cache: 'reload' });
              const res = await fetch(req);
              if (res && res.ok) {
                await cache.put(req, res);
              }
            } catch {
              // Skip individual optional precache misses cleanly
            }
          })
        );
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const keep = new Set([SHELL_CACHE_NAME, ASSETS_CACHE_NAME]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((k) => {
            if (!keep.has(k) && !k.startsWith(OTA_CACHE_PREFIX)) {
              return caches.delete(k);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (shouldBypassCache(url)) return;

  const isSameOrigin = url.origin === self.location.origin;
  const isFontRequest =
    url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';

  if (!isSameOrigin && !isFontRequest) return;

  // Navigation requests (HTML shell): Network-first with immediate offline cache fallback
  if (req.mode === 'navigate') {
    event.respondWith(
      (async () => {
        try {
          const networkRes = await fetch(req);
          if (networkRes && networkRes.ok) {
            const cache = await caches.open(SHELL_CACHE_NAME);
            void cache.put('./index.html', networkRes.clone());
            void cache.put(req, networkRes.clone());
            return networkRes;
          }
        } catch {
          // Offline — serve cached index.html immediately
        }

        const otaHit =
          (await matchFromActiveOtaCaches(req, { ignoreSearch: true })) ||
          (await matchFromActiveOtaCaches('./index.html')) ||
          (await matchFromActiveOtaCaches('./'));
        if (otaHit) return otaHit;

        const cachedExact = await caches.match(req, { ignoreSearch: true });
        if (cachedExact) return cachedExact;

        const cachedIndex =
          (await caches.match('./index.html')) ||
          (await caches.match('/index.html')) ||
          (await caches.match('./')) ||
          (await caches.match('/'));
        if (cachedIndex) return cachedIndex;

        return new Response('Offline — please reconnect once to cache game files.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        });
      })()
    );
    return;
  }

  // Fonts & static app bundles/modules/assets: Check OTA Cache first, then Shell/Assets Cache
  const targetCacheName =
    url.pathname.includes('/assets/') || isFontRequest
      ? ASSETS_CACHE_NAME
      : SHELL_CACHE_NAME;

  event.respondWith(
    (async () => {
      const otaCached = await matchFromActiveOtaCaches(req, {
        ignoreSearch: isFontRequest,
      });
      if (otaCached) {
        return otaCached;
      }

      const cache = await caches.open(targetCacheName);
      const cached =
        (await cache.match(req)) ||
        (await caches.match(req, { ignoreSearch: isFontRequest }));

      const networkPromise = fetch(req)
        .then((networkRes) => {
          if (networkRes && (networkRes.ok || networkRes.type === 'opaque')) {
            void cache.put(req, networkRes.clone());
          }
          return networkRes;
        })
        .catch(() => null);

      if (cached) {
        // Refresh in background when online, return cached instantaneously even when offline
        event.waitUntil(networkPromise);
        return cached;
      }

      const fresh = await networkPromise;
      if (fresh) return fresh;

      return new Response('', { status: 504, statusText: 'Offline' });
    })()
  );
});
