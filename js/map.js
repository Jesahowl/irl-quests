// Map view: MapLibre GL with OpenFreeMap vector tiles drawn in our own colours (js/map-style.js),
// falling back to CARTO Voyager raster tiles if the vector style can't load.

import { PLACE_STICKERS, questSticker } from './looks.js';
import { offset, haversine } from './util.js';
import { townStyle, addTrees, PITCH } from './map-style.js';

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
let base = null; // the provider's own style, kept for switching between day and night
let night = false;
let meMarker = null;
let questMarkers = new Map();
let following = true;
let onMapTap = null;
let reach = null; // { m: capture radius in metres, at: where the circle is drawn }

// The map library is most of the download, so the rest of the game starts without waiting for it.
const load = (tag, props) => new Promise((resolve, reject) => {
  document.head.append(Object.assign(document.createElement(tag), props, { onload: resolve, onerror: reject }));
});
const loadLibrary = () => Promise.all([
  load('link', { rel: 'stylesheet', href: 'vendor/maplibre/maplibre-gl.css' }),
  load('script', { src: 'vendor/maplibre/maplibre-gl.js' }),
]);

export async function initMap(container, center, { onTap, avatar, radius, dark = false } = {}) {
  night = dark;
  onMapTap = onTap;
  reach = { m: radius, at: center };
  const [style] = await Promise.all([fetch(VECTOR_STYLE).then((r) => r.json()).then((s) => { base = s; return townStyle(s, night); }).catch(() => RASTER_STYLE), loadLibrary()]);
  map = new maplibregl.Map({
    container,
    style,
    center: [center.lng, center.lat],
    zoom: 15.5,
    pitch: PITCH,
    attributionControl: { compact: true },
    dragRotate: true,
    pixelRatio: Math.min(window.devicePixelRatio || 1, 2), // 3x screens draw over twice the pixels for little visible gain
    refreshExpiredTiles: false,
  });
  map.on('style.load', () => { addTrees(map, night); drawReach(); drawTrail(); drawRoute(); });
  map.on('zoom', () => map.getContainer().classList.toggle('zoomed-out', map.getZoom() < 14.4)); // labels would pile up
  map.on('dragstart', () => { following = false; });
  map.on('click', (e) => { if (onMapTap) onMapTap({ lat: e.lngLat.lat, lng: e.lngLat.lng }); });

  const el = document.createElement('div');
  el.className = 'me-pin';
  el.innerHTML = `<img src="${avatar}" alt="You" draggable="false">`;
  meMarker = new maplibregl.Marker({ element: el }).setLngLat([center.lng, center.lat]).addTo(map);
  return map;
}

// Swaps the map's colours for day or night. Pins stay where they are.
export function setNight(dark) {
  if (!map || !base || dark === night) return;
  night = dark;
  map.setStyle(townStyle(base, night), { diff: false }); // drawn afresh, so the circle and trail go back on top
}

// The hat your companion wears, or none.
export function setHat(src) {
  const el = meMarker?.getElement();
  if (!el) return;
  const hat = el.querySelector('.hat');
  if (!src) hat?.remove();
  else if (hat) { if (hat.getAttribute('src') !== src) hat.src = src; } else el.insertAdjacentHTML('beforeend', `<img class="hat" src="${src}" alt="" draggable="false">`);
}

// ---------- Leaves dropped behind you as you walk ----------
const LEAF_EVERY_M = 32;
const LEAVES = 8;
let leaves = [];
let lastLeaf = null;
export function dropLeaves(pos) {
  if (!map) return;
  lastLeaf ??= pos;
  const steps = Math.floor(haversine(lastLeaf, pos) / LEAF_EVERY_M);
  if (!steps) return;
  const from = lastLeaf;
  for (let i = Math.max(1, steps - LEAVES + 1); i <= steps; i++) {
    const at = (k) => from[k] + (pos[k] - from[k]) * (i / steps);
    const el = document.createElement('div');
    el.className = 'leaf';
    el.innerHTML = `<i style="--r:${(i * 137) % 360}deg"></i>`;
    leaves.push(new maplibregl.Marker({ element: el }).setLngLat([at('lng'), at('lat')]).addTo(map));
    map.getCanvas().after(el); // under every pin
  }
  lastLeaf = { lat: pos.lat, lng: pos.lng };
  leaves.splice(0, Math.max(0, leaves.length - LEAVES)).forEach((m) => m.remove());
  leaves.forEach((m, i) => m.getElement().style.setProperty('--fade', 0.35 + (0.65 * (i + 1)) / leaves.length));
}
export function clearLeaves() { leaves.forEach((m) => m.remove()); leaves = []; lastLeaf = null; }

export function setAvatar(src) {
  const img = meMarker?.getElement().firstElementChild;
  if (img && img.getAttribute('src') !== src) img.src = src;
}

// ---------- The dashed circle: how close a quest must be to capture it ----------
function reachShape() {
  const ring = Array.from({ length: 65 }, (_, i) => { const p = offset(reach.at, reach.m, (i % 64) * 5.625); return [p.lng, p.lat]; });
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } };
}
function drawReach() {
  if (map.getSource('reach')) return;
  map.addSource('reach', { type: 'geojson', data: reachShape() });
  map.addLayer({ id: 'reach-fill', type: 'fill', source: 'reach', paint: { 'fill-color': night ? '#a79dff' : '#5b4cf5', 'fill-opacity': night ? 0.24 : 0.14 } });
  map.addLayer({ id: 'reach-line', type: 'line', source: 'reach', paint: { 'line-color': night ? '#c9c2ff' : '#5b4cf5', 'line-width': 2.5, 'line-dasharray': [2.4, 1.6] } });
}

// ---------- A treasure trail: the stops you've found, and the circle to search for the next ----------
let trail = null; // { found: [{lat,lng}], area: {lat,lng,m} | null, spot: {lat,lng} | null }
let trailMarkers = [];
const line = (points) => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map((p) => [p.lng, p.lat]) } });
function trailShapes() {
  const features = [];
  if (trail?.area) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [Array.from({ length: 65 }, (_, i) => { const p = offset(trail.area, trail.area.m, (i % 64) * 5.625); return [p.lng, p.lat]; })] } });
  if (trail?.found.length > 1) features.push(line(trail.found));
  return { type: 'FeatureCollection', features };
}
function drawTrail() {
  if (map.getSource('trail')) return;
  map.addSource('trail', { type: 'geojson', data: trailShapes() });
  const only = (type) => ['==', ['geometry-type'], type];
  map.addLayer({ id: 'trail-fill', type: 'fill', source: 'trail', filter: only('Polygon'), paint: { 'fill-color': '#ffb300', 'fill-opacity': 0.22 } });
  map.addLayer({ id: 'trail-edge', type: 'line', source: 'trail', filter: only('Polygon'), paint: { 'line-color': '#c77700', 'line-width': 3, 'line-dasharray': [2, 1.6] } });
  map.addLayer({ id: 'trail-line', type: 'line', source: 'trail', filter: only('LineString'), layout: { 'line-cap': 'round' }, paint: { 'line-color': '#c77700', 'line-width': 4, 'line-dasharray': [0.1, 2.2] } });
}
export function setTrail(next, onTap) {
  if (!map) return;
  trail = next;
  map.getSource('trail')?.setData(trailShapes());
  trailMarkers.forEach((m) => m.remove());
  const put = (p, name, cls) => {
    const el = document.createElement('div');
    el.innerHTML = `<img class="pin ${cls}" src="${pinSrc(name)}" alt="Treasure trail" draggable="false">`;
    el.addEventListener('click', (ev) => { ev.stopPropagation(); onTap(); });
    return new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, 4] }).setLngLat([p.lng, p.lat]).addTo(map);
  };
  trailMarkers = !trail ? [] : [...trail.found.map((p) => put(p, 'done', 'done')), ...(trail.spot ? [put(trail.spot, 'chest', '')] : [])];
}
// Fit a circle into the part of the map that's free. pad: pixels covered on each side.
export function showArea(a, pad) {
  if (!map) return;
  following = false;
  const c = [0, 90, 180, 270].map((d) => offset(a, a.m, d));
  map.fitBounds([[c[3].lng, c[2].lat], [c[1].lng, c[0].lat]], { padding: pad, maxZoom: 16.5, duration: 800 });
}

// ---------- A walk that joins quests: a dotted line, and a number on each stop ----------
let route = null; // { points: [{lat,lng}], stops: [{lat,lng,n}] }
let routeMarkers = [];
// Each leg bends a little, so it reads as a walk and not as streets to follow.
const bend = (a, b) => Array.from({ length: 13 }, (_, i) => {
  const t = i / 12;
  const side = 0.6 * t * (1 - t);
  return { lat: a.lat + (b.lat - a.lat) * t + (b.lng - a.lng) * side * 0.8, lng: a.lng + (b.lng - a.lng) * t - (b.lat - a.lat) * side };
});
const routeShape = () => (route?.points.length > 1 ? line(route.points.slice(1).flatMap((p, i) => bend(route.points[i], p))) : { type: 'FeatureCollection', features: [] });
function drawRoute() {
  if (map.getSource('route')) return;
  map.addSource('route', { type: 'geojson', data: routeShape() });
  const layout = { 'line-cap': 'round', 'line-join': 'round' };
  map.addLayer({ id: 'route-edge', type: 'line', source: 'route', layout, paint: { 'line-color': '#fff', 'line-width': 10, 'line-opacity': night ? 0.35 : 0.9 } });
  map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout, paint: { 'line-color': night ? '#ffd34f' : '#5b4cf5', 'line-width': 5.5, 'line-dasharray': [0.1, 1.9] } });
}
export function setRoute(next) {
  if (!map) return;
  route = next;
  map.getSource('route')?.setData(routeShape());
  routeMarkers.forEach((m) => m.remove());
  routeMarkers = (route?.stops || []).map((s) => {
    const el = Object.assign(document.createElement('div'), { className: 'route-n', textContent: s.n });
    return new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [23, -36] }).setLngLat([s.lng, s.lat]).addTo(map);
  });
}
// Puts something of the game's own over the ground but under every pin.
export function layUnderPins(el) { map?.getCanvas().after(el); }
// Fit some places into the part of the map that's free. pad: pixels covered on each side.
export function showPlaces(points, pad) {
  if (!map) return;
  following = false;
  const box = points.reduce((b, p) => b.extend([p.lng, p.lat]), new maplibregl.LngLatBounds());
  map.fitBounds(box, { padding: pad, maxZoom: 16.5, duration: 800 });
}

// A small still map for the back of a card. Returns a function that clears it away, or null if the map hasn't loaded.
export function stillMap(container, p) {
  if (!map?.isStyleLoaded()) return null;
  const style = map.getStyle();
  style.layers = style.layers.filter((l) => !['reach', 'trail', 'route'].includes(l.source));
  delete style.sources.reach;
  delete style.sources.trail;
  delete style.sources.route;
  const still = new maplibregl.Map({ container, style, center: [p.lng, p.lat], zoom: 15.2, interactive: false, attributionControl: { compact: true }, pixelRatio: Math.min(window.devicePixelRatio || 1, 2) });
  still.setPadding({ top: 40 }); // the pin stands above the spot, so the spot sits a little below the middle
  still.on('style.load', () => addTrees(still, night));
  return () => still.remove();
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
  if (map && pos) map.flyTo({ center: [pos.lng, pos.lat], zoom: Math.max(map.getZoom(), 15.5), pitch: PITCH, duration: 800 });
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
      el.innerHTML = `<img class="pin${type === 'weekly' ? ' weekly' : ''}" alt="${PLACE_STICKERS[type]} quest" draggable="false"><span class="pin-label"></span>`;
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

// Each pin's distance, with the closest quest standing out. describe(quest) gives { away, name, ready, part, hue } (part: how much is captured, 0 to 1),
// or null for a finished quest. Runs with every GPS reading, so it only touches what changed.
export function setNear(describe) {
  const list = [...questMarkers.values()].map((m) => ({ el: m.getElement(), info: describe(m.quest) }));
  const next = list.filter((x) => x.info).sort((a, b) => a.info.metres - b.info.metres)[0];
  for (const x of list) {
    const label = x.el.lastElementChild;
    const text = !x.info ? '' : x === next ? `${x.info.name}, ${x.info.away}` : x.info.away;
    if (label.textContent !== text) label.textContent = text;
    x.el.classList.toggle('ready', !!x.info?.ready);
    x.el.classList.toggle('next', x === next);
    const part = x.info?.part ?? null;
    x.el.classList.toggle('capturing', part != null);
    if (part != null) x.el.style.setProperty('--part', `${part * 100}%`);
    if (x === next || part != null) x.el.style.setProperty('--c', x.info.hue);
  }
}

export function resize() { if (map) map.resize(); }
