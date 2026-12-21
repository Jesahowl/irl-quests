// Map view: MapLibre GL with OpenFreeMap vector tiles (clean, Apple Maps-like),
// falling back to CARTO Voyager raster tiles if the vector style can't load.

// 3D stickers, one per quest type. icons/pins has the map versions, whose artwork touches the
// ground at y = 67 of 72; icons/stickers has the same art without a tip, for pop-ups.
const STICKERS = {
  explore: 'Explore', nature: 'Nature', local: 'Local', mystery: 'Mystery', deed: 'Good deed', weekly: 'Weekly',
  beach: 'Beach', playground: 'Playground', skate: 'Skate park', museum: 'Museum', food: 'Food', cinema: 'Cinema',
  arcade: 'Arcade', bowling: 'Bowling', sport: 'Sport', dogs: 'Dog park', zoo: 'Zoo', bookbox: 'Street library',
  art: 'Art', history: 'History', view: 'View', library: 'Library',
};
// A quest can name its sticker in q.pin; otherwise its category decides.
const stickerName = (q) => (q.tier === 'weekly' ? 'weekly' : [q.pin, q.cat].find((n) => Object.hasOwn(STICKERS, n)) || 'explore');
const pinSrc = (name) => `./icons/pins/${name}.svg`;
export const stickerSrc = (q) => `./icons/stickers/${stickerName(q)}.svg`;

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

export function initMap(container, center, { onTap } = {}) {
  onMapTap = onTap;
  map = new maplibregl.Map({
    container,
    style: VECTOR_STYLE,
    center: [center.lng, center.lat],
    zoom: 15.5,
    pitch: 35,
    attributionControl: { compact: true },
    dragRotate: true,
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
  if (following) map.easeTo({ center: [pos.lng, pos.lat], duration: 600 });
}

export function recenter(pos) {
  following = true;
  if (map && pos) map.flyTo({ center: [pos.lng, pos.lat], zoom: Math.max(map.getZoom(), 15.5), pitch: 35, duration: 800 });
}

export function flyTo(p) {
  following = false;
  if (map) map.flyTo({ center: [p.lng, p.lat], zoom: Math.max(map.getZoom(), 15.5), duration: 700 });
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
      const type = stickerName(q);
      const el = document.createElement('div');
      el.innerHTML = `<img class="pin${type === 'weekly' ? ' weekly' : ''}" alt="${STICKERS[type]} quest" draggable="false">`;
      el.addEventListener('click', (ev) => { ev.stopPropagation(); onSelect(q); });
      m = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, 4] }).setLngLat([q.lng, q.lat]).addTo(map);
      questMarkers.set(q.id, m);
    }
    const img = m.getElement().firstElementChild;
    const src = pinSrc(done ? 'done' : stickerName(q));
    if (img.getAttribute('src') !== src) img.src = src;
    img.classList.toggle('done', done);
  }
  for (const [id, m] of questMarkers) if (!keep.has(id)) { m.remove(); questMarkers.delete(id); }
}

export function resize() { if (map) map.resize(); }
