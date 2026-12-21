// App shell cache so IRL Quests opens fast and survives flaky signal.
const VERSION = 'irlq-v7';
const STICKERS = [
  'explore', 'nature', 'local', 'mystery', 'deed', 'weekly', 'done', 'beach', 'playground', 'skate', 'museum', 'food',
  'cinema', 'arcade', 'bowling', 'sport', 'dogs', 'zoo', 'bookbox', 'art', 'history', 'view', 'library',
];
const TABS = ['map', 'quests', 'cards', 'feed', 'me'];
const SHELL = [
  './', './index.html', './css/app.css', './manifest.webmanifest',
  './js/main.js', './js/store.js', './js/util.js', './js/quests.js', './js/progress.js', './js/camera.js', './js/map.js',
  './vendor/maplibre/maplibre-gl.js', './vendor/maplibre/maplibre-gl.css',
  './icons/icon-192.png', './icons/apple-touch-icon.png',
  ...STICKERS.flatMap((n) => [`./icons/pins/${n}.svg`, `./icons/stickers/${n}.svg`]),
  ...TABS.map((n) => `./icons/tabs/${n}.svg`),
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (url.origin === location.origin) {
    // Network first for our own files (so updates show up), cache as fallback.
    // no-cache makes the browser check with GitHub Pages instead of reusing its 10-minute HTTP cache.
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((res) => {
      const copy = res.clone();
      caches.open(VERSION).then((c) => c.put(e.request, copy));
      return res;
    }).catch(() => caches.match(e.request)));
  } else if (/tiles\.openfreemap\.org|basemaps\.cartocdn\.com/.test(url.host)) {
    // Map tiles: cache first.
    e.respondWith(caches.open('irlq-tiles').then(async (c) => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const res = await fetch(e.request);
      if (res.ok) c.put(e.request, res.clone());
      return res;
    }));
  }
});
