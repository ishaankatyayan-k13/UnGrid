const cacheName = 'ungrid-shell-v1';
const shell = ['/offline.html', '/icons/workbook-192.png', '/icons/workbook-512.png', '/style.css', '/download.css'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(shell)));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('ungrid-shell-') && key !== cacheName) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  // Only workbook page navigations receive the offline fallback. API and
  // attachment requests always pass directly to the network.
  if (request.mode === 'navigate' && ['/', '/excel.html', '/business.html'].includes(url.pathname)) {
    event.respondWith(fetch(request).catch(() => caches.match('/offline.html')));
  } else if (!url.search && shell.includes(url.pathname)) {
    event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(request)) || fetch(request)));
  }
});
