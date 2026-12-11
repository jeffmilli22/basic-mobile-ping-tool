const CACHE_NAME = 'basic-mobile-ping-v1';
const APP_SHELL_URL = new URL('/', self.location.origin).href;
const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const shellResponse = await fetch(APP_SHELL_URL, { cache: 'reload' });
      if (!shellResponse.ok) {
        throw new Error(`Could not cache the app shell: ${shellResponse.status}`);
      }

      const html = await shellResponse.clone().text();
      await cache.put(APP_SHELL_URL, shellResponse);

      const assets = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
        .map((match) => new URL(match[1], self.location.origin))
        .filter((url) => url.origin === self.location.origin && /\.(?:js|css)$/.test(url.pathname));

      await Promise.all(
        [...PRECACHE_URLS.map((url) => new URL(url, self.location.origin)), ...assets].map(
          async (url) => {
            const response = await fetch(url.href, { cache: 'reload' });
            if (!response.ok) {
              throw new Error(`Could not cache app resource ${url.pathname}: ${response.status}`);
            }
            await cache.put(url.href, response);
          }
        )
      );

      await self.skipWaiting();
    })()
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name.startsWith('basic-mobile-ping-') && name !== CACHE_NAME)
          .map((name) => caches.delete(name))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (
    request.method !== 'GET' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js'
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(async (response) => {
          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put(APP_SHELL_URL, response.clone());
          }
          return response;
        })
        .catch(async () => (await caches.match(request)) ?? (await caches.match(APP_SHELL_URL)) ?? Response.error())
    );
    return;
  }

  event.respondWith(
    (async () => {
      const cachedResponse = await caches.match(request);
      if (cachedResponse) return cachedResponse;

      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      }
      return response;
    })()
  );
});
