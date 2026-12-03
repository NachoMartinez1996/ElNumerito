const CACHE_NAME = 'numeritos-v4.2.1';
const ASSETS = ['./index.html','./styles.css?v=4.2.1','./app.js?v=4.2.1','./manifest.json','./android-chrome-192x192.png','./android-chrome-512x512.png','./apple-touch-icon.png','./favicon.ico','./favicon-16x16.png','./favicon-32x32.png'];
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(ASSETS.map(url => new Request(url, {cache:'reload'})));
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('numeritos-') && k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    if (req.mode === 'navigate') {
      try {
        const response = await fetch(req, {cache:'no-cache'});
        if (response.ok) return response;
      } catch {}
      return (await cache.match('./index.html')) || Response.error();
    }
    const cached = await cache.match(req);
    if (cached) return cached;
    try {
      const response = await fetch(req);
      if (response.ok) await cache.put(req, response.clone());
      return response;
    } catch { return Response.error(); }
  })());
});
