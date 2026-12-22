// Map view: MapLibre GL with OpenFreeMap vector tiles (clean, Apple Maps-like),
// falling back to CARTO Voyager raster tiles if the vector style can't load.

import { PLACE_STICKERS, questSticker } from './looks.js';
import { offset } from './util.js';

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
let reach = null; // { m: check-in radius in metres, at: where the circle is drawn }

// The map library is most of the download, so the rest of the game starts without waiting for it.
const load = (tag, props) => new Promise((resolve, reject) => {
  document.head.append(Object.assign(document.createElement(tag), props, { onload: resolve, onerror: reject }));
});
const loadLibrary = () => Promise.all([
  load('link', { rel: 'stylesheet', href: 'vendor/maplibre/maplibre-gl.css' }),
  load('script', { src: 'vendor/maplibre/maplibre-gl.js' }),
]);

export async function initMap(container, center, { onTap, avatar, radius } = {}) {
  onMapTap = onTap;
  reach = { m: radius, at: center };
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
  map.on('style.load', () => { hideBusStops(); warmPaper(); drawReach(); });
  map.on('dragstart', () => { following = false; });
  map.on('click', (e) => { if (onMapTap) onMapTap({ lat: e.lngLat.lat, lng: e.lngLat.lng }); });

  const el = document.createElement('div');
  el.className = 'me-pin';
  el.innerHTML = `<img src="${avatar}" alt="You" draggable="false">`;
  meMarker = new maplibregl.Marker({ element: el }).setLngLat([center.lng, center.lat]).addTo(map);
  return map;
}

export function setAvatar(src) {
  const img = meMarker?.getElement().firstElementChild;
  if (img && img.getAttribute('src') !== src) img.src = src;
}

// ---------- Warm paper colours ----------
// Recolours the style's own layers by what they draw, so roads, parks and water keep all their detail.
const PAPER = { land: '#f6efdf', block: '#fbf7ec', homes: 'rgba(251, 247, 236, .5)', edge: '#e6dabf', civic: '#f3e8d0', park: '#bfe5a4', pitch: '#cdeab4', sand: '#f7e6b0', water: '#9ed8f5', road: '#ffffff', main: '#ffe9b8', rail: '#d3c9b4' };
function paperColour(layer) {
  const { id, type } = layer;
  if (type === 'background') return PAPER.land;
  switch (layer['source-layer']) {
    case 'water': case 'waterway': return PAPER.water;
    case 'park': return PAPER.park;
    case 'landcover': return /sand/.test(id) ? PAPER.sand : /ice/.test(id) ? null : PAPER.park;
    case 'landuse': return /pitch|track/.test(id) ? PAPER.pitch : /cemetery/.test(id) ? PAPER.park : /residential/.test(id) ? PAPER.homes : PAPER.civic;
    case 'building': return PAPER.block;
    case 'transportation': return /casing/.test(id) ? PAPER.edge : /rail/.test(id) ? PAPER.rail : /motorway|trunk|primary/.test(id) ? PAPER.main : PAPER.road;
    default: return null;
  }
}
const COLOUR_OF = { background: 'background-color', fill: 'fill-color', line: 'line-color', 'fill-extrusion': 'fill-extrusion-color' };
function warmPaper() {
  for (const layer of map.getStyle()?.layers || []) {
    const prop = COLOUR_OF[layer.type];
    const colour = prop && paperColour(layer);
    if (!colour || layer.paint?.['fill-pattern'] || layer.paint?.['line-pattern']) continue;
    map.setPaintProperty(layer.id, prop, colour);
    if (layer.type === 'fill' && layer['source-layer'] === 'building') map.setPaintProperty(layer.id, 'fill-outline-color', PAPER.edge);
  }
}

// ---------- The dashed circle: how close a quest must be to check in ----------
function reachShape() {
  const ring = Array.from({ length: 65 }, (_, i) => { const p = offset(reach.at, reach.m, (i % 64) * 5.625); return [p.lng, p.lat]; });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}
function drawReach() {
  if (map.getSource('reach')) return;
  map.addSource('reach', { type: 'geojson', data: reachShape() });
  map.addLayer({ id: 'reach-fill', type: 'fill', source: 'reach', paint: { 'fill-color': '#5b4cf5', 'fill-opacity': 0.14 } });
  map.addLayer({ id: 'reach-line', type: 'line', source: 'reach', paint: { 'line-color': '#5b4cf5', 'line-width': 2.5, 'line-dasharray': [2.4, 1.6] } });
}

// A small still map for the back of a card. Returns a function that clears it away, or null if the map hasn't loaded.
export function stillMap(container, p) {
  if (!map?.isStyleLoaded()) return null;
  const style = map.getStyle();
  style.layers = style.layers.filter((l) => l.source !== 'reach');
  delete style.sources.reach;
  const still = new maplibregl.Map({ container, style, center: [p.lng, p.lat], zoom: 15.2, interactive: false, attributionControl: { compact: true }, pixelRatio: Math.min(window.devicePixelRatio || 1, 2) });
  still.setPadding({ top: 40 }); // the pin stands above the spot, so the spot sits a little below the middle
  return () => still.remove();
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
  if (Math.hypot(reach.at.lat - pos.lat, reach.at.lng - pos.lng) > 0.00002) {
    reach.at = { lat: pos.lat, lng: pos.lng };
    map.getSource('reach')?.setData(reachShape());
  }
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
      el.firstElementChild.style.setProperty('--i', questMarkers.size % 12);
      m = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, 4] }).setLngLat([q.lng, q.lat]).addTo(map);
      m.quest = q;
      questMarkers.set(q.id, m);
    }
    const img = m.getElement().firstElementChild;
    const src = pinSrc(done ? 'done' : questSticker(q));
    if (img.getAttribute('src') !== src) img.src = src;
    img.classList.toggle('done', done);
  }
  for (const [id, m] of questMarkers) if (!keep.has(id)) { m.remove(); questMarkers.delete(id); }
}

// isReady(quest) says which pins the player can finish from where they stand.
export function setReady(isReady) {
  for (const m of questMarkers.values()) m.getElement().classList.toggle('ready', isReady(m.quest));
}

export function resize() { if (map) map.resize(); }
