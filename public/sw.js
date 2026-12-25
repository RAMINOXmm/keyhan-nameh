/* Keyhan-Nameh v2.2 Service Worker — Tier-Aware Offline PWA Cache */

const CACHE_VERSION = 'v3.1';
const SHELL_CACHE = `kn-shell-${CACHE_VERSION}`;
const STANDARD_CACHE = `kn-assets-standard-${CACHE_VERSION}`;
const ULTRA_CACHE = `kn-assets-ultra-${CACHE_VERSION}`;
const ACTIVE_CACHES = [SHELL_CACHE, STANDARD_CACHE, ULTRA_CACHE];

const SHELL_PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
  '/fonts/vazirmatn-arabic.woff2',
  '/fonts/vazirmatn-latin.woff2',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      await Promise.allSettled(
        SHELL_PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith('kn-') && !ACTIVE_CACHES.includes(key))
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

function isCacheableResponse(res) {
  return res && res.status === 200 && res.type === 'basic';
}

async function networkFirstNavigation(request) {
  const cache = await caches.open(SHELL_CACHE);
  try {
    const fresh = await fetch(request);
    if (isCacheableResponse(fresh)) {
      cache.put('/index.html', fresh.clone()).catch(() => undefined);
    }
    return fresh;
  } catch {
    return (
      (await cache.match('/index.html')) ||
      (await cache.match('/')) ||
      new Response('آفلاین — صفحه ذخیره نشده است.', {
        status: 503,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
      })
    );
  }
}

async function cacheFirst(request, cacheName, populate = true) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;

  const fresh = await fetch(request);
  if (populate && isCacheableResponse(fresh)) {
    cache.put(request, fresh.clone()).catch(() => undefined);
  }
  return fresh;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only intercept same-origin requests (never cache cross-origin NASA live APIs)
  if (url.origin !== self.location.origin) return;

  // Navigation requests: network-first with instant offline fallback to app shell
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  const pathname = url.pathname;

  // Ultra 4K/8K pack (ready for v2.4 / v2.5)
  if (pathname.startsWith('/assets/v2/ultra/')) {
    event.respondWith(cacheFirst(request, ULTRA_CACHE, true));
    return;
  }

  // Standard 2K textures + 64 catalog portraits
  if (pathname.startsWith('/assets/v2/') || pathname.startsWith('/images/')) {
    event.respondWith(cacheFirst(request, STANDARD_CACHE, true));
    return;
  }

  // Core hashed app shell assets, local Vazirmatn fonts, icons & manifest
  if (
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/icons/') ||
    pathname === '/favicon.svg' ||
    pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(cacheFirst(request, SHELL_CACHE, true));
  }
});

async function measureCache(name) {
  const exists = await caches.has(name);
  if (!exists) return { count: 0, bytes: 0 };
  const cache = await caches.open(name);
  const keys = await cache.keys();
  let bytes = 0;
  for (const req of keys) {
    const res = await cache.match(req);
    if (!res) continue;
    const len = res.headers.get('content-length');
    if (len && Number.isFinite(Number(len))) {
      bytes += Number(len);
    } else {
      try {
        const blob = await res.clone().blob();
        bytes += blob.size;
      } catch {
        // ignore unreadable entries
      }
    }
  }
  return { count: keys.length, bytes };
}

self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || typeof data !== 'object') return;
  const reply = (payload) => {
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(payload);
    }
  };

  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'GET_CACHE_STATS') {
    event.waitUntil(
      Promise.all([
        measureCache(SHELL_CACHE),
        measureCache(STANDARD_CACHE),
        measureCache(ULTRA_CACHE),
      ]).then(([shell, standard, ultra]) => {
        reply({
          version: CACHE_VERSION,
          shell,
          standard,
          ultra,
        });
      })
    );
    return;
  }

  if (data.type === 'CLEAR_CACHE') {
    const tier = data.tier || 'standard';
    const targets =
      tier === 'all'
        ? ACTIVE_CACHES
        : tier === 'ultra'
          ? [ULTRA_CACHE]
          : [STANDARD_CACHE];
    event.waitUntil(
      Promise.all(targets.map((name) => caches.delete(name))).then(() => {
        reply({ ok: true, tier });
      })
    );
  }
});
