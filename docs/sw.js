// Minimal service worker: cache the app shell so it opens offline; data is always fetched live.
const C = 'mapalert-v1';
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(['./', './index.html', './manifest.json', './icon.svg']))));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin === location.origin) e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
