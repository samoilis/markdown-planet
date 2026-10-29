// Offline support: the app shell is precached; everything same-origin is served
// stale-while-revalidate, so a new deploy shows up on the next launch.
const CACHE = 'mdv-v1';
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
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()));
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

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // File launches and reloads may carry a query string; they all get the same shell.
    const cached = await cache.match(request, { ignoreSearch: request.mode === 'navigate' }) ??
      (request.mode === 'navigate' ? await cache.match('./') : undefined);
    const network = fetch(request).then((response) => {
      if (response.ok && response.type === 'basic') cache.put(request, response.clone());
      return response;
    });
    if (cached) {
      event.waitUntil(network.catch(() => {}));
      return cached;
    }
    return network;
  })());
});
