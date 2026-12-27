// Service worker: the app, its libraries, borders, place names and the offline map work without internet;
// threat data is always fetched live. Each response refreshes the cached copy.
const C = 'mapalert-v2';
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(["./", "./index.html", "./manifest.json", "./icon.svg", "./icon-192.png", "./lib/app-oblasts.geojson", "./lib/app-raions.geojson", "./lib/basemap.json", "./lib/chat.js", "./lib/hear.js", "./lib/join.js", "./lib/days.js", "./lib/more.js", "./lib/detect.js", "./lib/qrcode.js", "./lib/leaflet.css", "./lib/leaflet.js", "./lib/places.json"]))));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin === location.origin) e.respondWith(fetch(e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; })
    .catch(() => caches.match(e.request, {ignoreSearch: true})));
});
