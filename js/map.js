// Map view: MapLibre GL with OpenFreeMap vector tiles (clean, Apple Maps-like),
// falling back to CARTO Voyager raster tiles if the vector style can't load.

import { PLACE_STICKERS, questSticker } from './looks.js';

// icons/pins has the map versions of the place stickers, whose artwork touches the ground at y = 67 of 72.
const pinSrc = (name) => `./icons/pins/${name}.svg`;

const VECTOR_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const RASTER_STYLE = {
  version: 8,
  sources: {
    carto: {
      type: 'raster',
      tiles: ['a', 'b', 'c', 'd'].map((s) => `https://${s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png`),
      tileSize: 256,
      attribution: '© OpenStreetMap contributors © CARTO',
    },
  },
  layers: [{ id: 'carto', type: 'raster', source: 'carto' }],
};

let map = null;
let meMarker = null;
let questMarkers = new Map();
let following = true;
let onMapTap = null;

// The map library is most of the download, so the rest of the game starts without waiting for it.
const load = (tag, props) => new Promise((resolve, reject) => {
  document.head.append(Object.assign(document.createElement(tag), props, { onload: resolve, onerror: reject }));
});
const loadLibrary = () => Promise.all([
  load('link', { rel: 'stylesheet', href: 'vendor/maplibre/maplibre-gl.css' }),
  load('script', { src: 'vendor/maplibre/maplibre-gl.js' }),
]);

export async function initMap(container, center, { onTap } = {}) {
  onMapTap = onTap;
  await loadLibrary();
  map = new maplibregl.Map({
    container,
    style: VECTOR_STYLE,
    center: [center.lng, center.lat],
    zoom: 15.5,
    pitch: 35,
    attributionControl: { compact: true },
    dragRotate: true,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2), // 3x screens draw over twice the pixels for little visible gain
    refreshExpiredTiles: false,
  });
  let fellBack = false;
  map.on('error', (e) => {
    // If the vector style itself fails (offline / blocked), switch to raster once.
    if (!fellBack && !map.isStyleLoaded() && String(e?.error?.message || '').match(/style|fetch|Failed/i)) {
      fellBack = true;
      map.setStyle(RASTER_STYLE);
    }
  });
  map.on('style.load', hideBusStops);
  map.on('dragstart', () => { following = false; });
  map.on('click', (e) => { if (onMapTap) onMapTap({ lat: e.lngLat.lat, lng: e.lngLat.lng }); });

  const el = document.createElement('div');
  el.className = 'me-dot';
  meMarker = new maplibregl.Marker({ element: el }).setLngLat([center.lng, center.lat]).addTo(map);
  return map;
}

// ---------- Hide bus stops ----------
// OpenMapTiles puts bus stops in the "poi" source layer with class "bus"
// (subclass bus_stop / bus_station). Add an exclusion to every layer that draws it.
const LEGACY_OPS = new Set(['==', '!=', '<', '>', '<=', '>=', 'in', '!in', 'has', '!has', 'all', 'any', 'none']);
function isLegacyFilter(f) {
  if (!Array.isArray(f) || !LEGACY_OPS.has(f[0])) return false;
  if (['all', 'any', 'none'].includes(f[0])) return f.slice(1).every(isLegacyFilter);
  return typeof f[1] === 'string';
}
function hideBusStops() {
  const style = map.getStyle();
  for (const layer of style?.layers || []) {
    if (layer['source-layer'] !== 'poi') continue;
    const existing = map.getFilter(layer.id);
    let filter;
    if (existing && isLegacyFilter(existing)) {
      filter = ['all', existing, ['!=', 'class', 'bus'], ['!in', 'subclass', 'bus_stop', 'bus_station']];
    } else {
      const noBus = ['all',
        ['!=', ['get', 'class'], 'bus'],
        ['!', ['in', ['get', 'subclass'], ['literal', ['bus_stop', 'bus_station']]]]];
      filter = existing ? ['all', existing, noBus] : noBus;
    }
    map.setFilter(layer.id, filter);
  }
}

export function setMe(pos) {
  if (!map || !pos) return;
  meMarker.setLngLat([pos.lng, pos.lat]);
  const c = map.getCenter();
  const off = Math.hypot(c.lat - pos.lat, c.lng - pos.lng) > 0.00002; // about 2 m, so GPS jitter doesn't keep the map redrawing
  if (following && off) map.easeTo({ center: [pos.lng, pos.lat], duration: 600 });
}

export function recenter(pos) {
  following = true;
  if (map && pos) map.flyTo({ center: [pos.lng, pos.lat], zoom: Math.max(map.getZoom(), 15.5), pitch: 35, duration: 800 });
}

export function flyTo(p) {
  following = false;
  if (map) map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 15.5), duration: 700 });
}

// Put a quest in the middle of the uncovered part of the map (dy = how far that is from the map's centre).
export function focusQuest(q, dy = 0) {
  for (const [id, m] of questMarkers) m.getElement().classList.toggle('focus', id === q?.id);
  if (!map || q?.lat == null) return;
  following = false;
  map.easeTo({ center: [q.lng, q.lat], zoom: Math.max(map.getZoom(), 15), offset: [0, dy], duration: 500 });
}

export function setQuests(quests, completed, onSelect) {
  if (!map) return;
  const keep = new Set();
  for (const q of quests) {
    if (q.lat == null) continue;
    keep.add(q.id);
    const done = !!completed[q.id];
    let m = questMarkers.get(q.id);
    if (!m) {
      const type = questSticker(q);
      const el = document.createElement('div');
      el.innerHTML = `<img class="pin${type === 'weekly' ? ' weekly' : ''}" alt="${PLACE_STICKERS[type]} quest" draggable="false">`;
      el.addEventListener('click', (ev) => { ev.stopPropagation(); onSelect(q); });
      m = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, 4] }).setLngLat([q.lng, q.lat]).addTo(map);
      questMarkers.set(q.id, m);
    }
    const img = m.getElement().firstElementChild;
    const src = pinSrc(done ? 'done' : questSticker(q));
    if (img.getAttribute('src') !== src) img.src = src;
    img.classList.toggle('done', done);
  }
  for (const [id, m] of questMarkers) if (!keep.has(id)) { m.remove(); questMarkers.delete(id); }
}

export function resize() { if (map) map.resize(); }
