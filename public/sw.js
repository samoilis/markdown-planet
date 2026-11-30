// Offline support. Requests go to the network first so the page and its scripts always
// come from the same deploy; the cache is the fallback when offline or when the network
// is slower than NETWORK_TIMEOUT.
const CACHE = 'mdp-v1';
const NETWORK_TIMEOUT = 3000;
const SHELL = [
  './',
  'index.html',
  'app.js',
  'styles.css',
  'manifest.webmanifest',
  'sample.md',
  'vendor/marked.esm.js',
  'vendor/purify.esm.js',
  'vendor/highlight.min.js',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // File launches and reloads of the app may carry a query string; they all share one shell entry.
  const shell = request.mode === 'navigate' && /\/(index\.html)?$/.test(url.pathname);

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const cacheKey = shell ? './' : request;
    const network = fetch(url.href.split('#')[0], { cache: 'no-cache', credentials: 'same-origin' }).then((response) => {
      if (response.ok) cache.put(cacheKey, response.clone());
      return response;
    });
    event.waitUntil(network.catch(() => {}));
    const timeout = new Promise((resolve) => setTimeout(resolve, NETWORK_TIMEOUT));
    try {
      const response = await Promise.race([network, timeout]);
      if (response) return response;
    } catch {}
    const cached = await cache.match(cacheKey, { ignoreSearch: shell });
    return cached ?? network;
  })());
});
