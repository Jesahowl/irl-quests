// App shell cache so IRL Quests opens fast and survives flaky signal.
// Bump VERSION with every release: phones then fetch the whole new version at once and switch over.
const VERSION = 'irlq-v24';
const TILE_LIMIT = 800;
const STICKERS = [
  'explore', 'nature', 'local', 'mystery', 'deed', 'weekly', 'done', 'beach', 'playground', 'skate', 'museum', 'food',
  'cinema', 'arcade', 'bowling', 'sport', 'dogs', 'zoo', 'bookbox', 'art', 'history', 'view', 'library',
  'magnifier', 'chest', 'rain', 'sun', 'cloud', 'wind', 'fog', 'snow', 'sunrise', 'sunset', 'moon',
];
// Avatars, gear, items and the like: no map pin.
const OBJECTS = [
  'beanie', 'bear', 'boots', 'chest-open', 'coin', 'egg1', 'egg2', 'egg3', 'cowboy', 'goldcrown', 'goldpanda', 'leaves', 'mortar', 'nightowl', 'partyhat', 'pirate', 'saver', 'snowfox', 'snowtiger', 'wizard',
  'cap', 'cape', 'clover', 'compass', 'crown', 'flame', 'fox', 'frog', 'lens', 'octopus',
  'oldmap', 'owl', 'pack', 'panda', 'penguin', 'potion', 'shoe', 'star', 'tiger', 'tophat', 'unicorn',
];
const TABS = ['map', 'quests', 'cards', 'feed', 'me'];
const SHELL = [
  './', './index.html', './css/app.css', './css/duel.css', './css/glass.css', './css/shop.css', './css/trail.css', './css/collection.css', './css/walks.css', './manifest.webmanifest',
  './js/main.js', './js/store.js', './js/util.js', './js/quests.js', './js/progress.js', './js/map.js', './js/map-style.js', './js/looks.js', './js/duel.js', './js/duel-rules.js', './js/coins.js', './js/shop.js', './js/sky.js', './js/trail.js', './js/page.js', './js/sets.js', './js/collection.js', './js/companion.js', './js/daily-chest.js', './js/pairs.js', './js/capture.js', './js/eggs.js', './js/week-goal.js', './js/route.js', './js/share.js', './js/social.js', './js/social-sample.js', './css/social.css',
  './vendor/maplibre/maplibre-gl.js', './vendor/maplibre/maplibre-gl.css',
  './icons/icon-192.png', './icons/apple-touch-icon.png',
  ...STICKERS.flatMap((n) => [`./icons/pins/${n}.svg`, `./icons/stickers/${n}.svg`]),
  ...OBJECTS.map((n) => `./icons/stickers/${n}.svg`),
  ...TABS.map((n) => `./icons/tabs/${n}.svg`),
];
self.addEventListener('install', (e) => {
  // 'reload' skips the browser's own 10-minute copy, so an update never mixes old and new files.
  const files = SHELL.map((url) => new Request(url, { cache: 'reload' }));
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(files)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  const keep = [VERSION, 'irlq-tiles'];
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// Our own files: answer from the saved copy straight away, then check for a newer one in the background for next time.
async function ownFile(e) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(e.request, { ignoreSearch: true });
  const fresh = () => fetch(e.request, { cache: 'no-cache' }).then(async (res) => {
    if (res.ok) await cache.put(e.request, res.clone());
    return res;
  });
  if (!hit) return fresh();
  if (!e.request.url.includes('/vendor/')) e.waitUntil(fresh().catch(() => {}));
  return hit;
}

// Map tiles: saved copy first. The oldest go once there are too many.
let tilesAdded = 0;
async function tile(e) {
  const cache = await caches.open('irlq-tiles');
  const hit = await cache.match(e.request);
  if (hit) return hit;
  const res = await fetch(e.request);
  if (res.ok) {
    const copy = res.clone();
    e.waitUntil(cache.put(e.request, copy).then(async () => {
      if (++tilesAdded % 50) return;
      const keys = await cache.keys();
      await Promise.all(keys.slice(0, Math.max(0, keys.length - TILE_LIMIT)).map((k) => cache.delete(k)));
    }));
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin === location.origin) e.respondWith(ownFile(e));
  else if (/tiles\.openfreemap\.org|basemaps\.cartocdn\.com/.test(url.host)) e.respondWith(tile(e));
});
