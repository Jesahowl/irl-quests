// The "Clear day" map: our own layers over OpenStreetMap data in the OpenMapTiles layout.
// Soft 3D buildings, leafy parks and golden main roads, kept quiet so the quest stickers stand out.
// Only what is listed here is drawn, so shops, bus stops and other markers stay off the map.

const DAY = {
  land: '#e9edf2', homes: '#edf0f4', civic: '#e4e2f1',
  park: '#a9e293', wood: '#8bd27c', pitch: '#95d987', sand: '#fbe9ad', water: '#6cc8f8', shore: '#ffffff',
  street: '#ffffff', streetEdge: '#cdd4de', main: '#ffd968', mainEdge: '#eab93a', path: '#f4fbec', rail: '#b9c0cc',
  buildings: ['#ffffff', '#fff4e4', '#f3f6fb'], tree: ['#58a955', '#74c969', '#a5e595'],
  text: '#4f5869', halo: '#ffffff', light: 0.28,
};
// The same town after sunset, with some windows lit.
const NIGHT = {
  land: '#2b3266', homes: '#2f376d', civic: '#363674',
  park: '#23604f', wood: '#1c5146', pitch: '#2a6c57', sand: '#6a5f63', water: '#1b4f9e', shore: '#4d7fd0',
  street: '#5b64a3', streetEdge: '#1d2250', main: '#f0b84a', mainEdge: '#8a5a1c', path: '#4a5a85', rail: '#6a70a8',
  buildings: ['#6d74bd', '#ffd58a', '#7d84cc'], tree: ['#154438', '#2a7560', '#3f9478'],
  text: '#ffffff', halo: '#1d2250', light: 0.28,
};
export const PITCH = 45;

const MAIN = ['motorway', 'trunk', 'primary', 'secondary'];
const STREETS = ['tertiary', 'minor', 'service', 'busway', 'street', 'street_limited'];
const PATHS = ['path', 'track', 'pedestrian'];
const RAILS = ['rail', 'transit'];
const isClass = (list) => ['match', ['get', 'class'], list, true, false];
// Lines only (squares and piers are shapes), and nothing that runs underground.
const roads = (list) => ['all', isClass(list), ['!=', ['geometry-type'], 'Polygon'], ['!=', ['get', 'brunnel'], 'tunnel']];

// Widths in pixels by zoom level. Driveways and car park lanes are drawn at half width.
const byZoom = (stops, value = (w) => w) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops.flatMap(([z, w]) => [z, value(w)])];
const STREET_W = [[12, 0.6], [14, 3], [15.5, 9.4], [17, 23], [19, 63]];
const MAIN_W = [[10, 1], [12, 2.7], [14, 7.4], [15.5, 15.8], [17, 34], [19, 88]];
const EDGE = 2.4;
const streetWidth = (edge) => byZoom(STREET_W, (w) => ['match', ['get', 'class'], 'service', w * 0.5 + edge, w + edge]);
const mainWidth = (edge) => byZoom(MAIN_W, (w) => w + edge);

// Neighbours get different colours, and a building keeps its own from one visit to the next.
const buildingColour = (C) => ['match', ['%', ['to-number', ['coalesce', ['id'], ['get', 'render_height']], 0], C.buildings.length], 1, C.buildings[1], 2, C.buildings[2], C.buildings[0]];
// Buildings rise out of the ground as you zoom in.
const rise = (prop, fallback) => ['interpolate', ['linear'], ['zoom'], 14.2, 0, 15, ['min', 57, ['to-number', ['get', prop], fallback]]];

// base: the map provider's own style, which says where the data and lettering come from.
export function townStyle(base, night = false) {
  const C = night ? NIGHT : DAY;
  const [source, tiles] = Object.entries(base.sources).find(([, s]) => s.type === 'vector');
  const layer = (id, type, from, paint, filter, more) => ({ id, type, source, 'source-layer': from, paint, ...(filter && { filter }), ...more });
  const round = { layout: { 'line-cap': 'round', 'line-join': 'round' } };
  const layers = [
    { id: 'land', type: 'background', paint: { 'background-color': C.land } },
    layer('homes', 'fill', 'landuse', { 'fill-color': C.homes }, isClass(['residential', 'suburb', 'neighbourhood'])),
    layer('civic', 'fill', 'landuse', { 'fill-color': C.civic }, isClass(['school', 'university', 'college', 'hospital', 'commercial', 'retail', 'industrial', 'stadium', 'railway'])),
    layer('reserve', 'fill', 'park', { 'fill-color': C.park, 'fill-opacity': 0.6 }),
    layer('grass', 'fill', 'landcover', { 'fill-color': C.park }, isClass(['grass', 'farmland', 'wetland'])),
    layer('wood', 'fill', 'landcover', { 'fill-color': C.wood }, isClass(['wood'])),
    layer('sand', 'fill', 'landcover', { 'fill-color': C.sand }, isClass(['sand'])),
    layer('gardens', 'fill', 'landuse', { 'fill-color': C.park }, isClass(['cemetery', 'zoo'])),
    layer('trees', 'fill', 'landcover', { 'fill-pattern': 'trees' }, isClass(['grass', 'wood']), { minzoom: 13.5 }),
    layer('pitch', 'fill', 'landuse', { 'fill-color': C.pitch }, isClass(['pitch', 'playground', 'track'])),
    layer('stream', 'line', 'waterway', { 'line-color': C.water, 'line-width': byZoom([[12, 1], [15.5, 3], [18, 10]]) }, ['!=', ['get', 'brunnel'], 'tunnel'], round),
    layer('shore', 'line', 'water', { 'line-color': C.shore, 'line-width': byZoom([[12, 1.5], [15.5, 7], [18, 16]]) }, null, { layout: { 'line-join': 'round' } }),
    layer('water', 'fill', 'water', { 'fill-color': C.water }),
    layer('path', 'line', 'transportation', { 'line-color': C.path, 'line-width': byZoom([[14, 0.8], [15.5, 2], [18, 6]]) }, roads(PATHS), { minzoom: 14, ...round }),
    layer('rail', 'line', 'transportation', { 'line-color': C.rail, 'line-width': byZoom([[12, 0.8], [15.5, 3], [18, 7]]), 'line-dasharray': [3, 1] }, roads(RAILS)),
    layer('street-edge', 'line', 'transportation', { 'line-color': C.streetEdge, 'line-width': streetWidth(EDGE) }, roads(STREETS), { minzoom: 13, ...round }),
    layer('main-edge', 'line', 'transportation', { 'line-color': C.mainEdge, 'line-width': mainWidth(EDGE) }, roads(MAIN), round),
    layer('street', 'line', 'transportation', { 'line-color': C.street, 'line-width': streetWidth(0) }, roads(STREETS), { minzoom: 12, ...round }),
    layer('main', 'line', 'transportation', { 'line-color': C.main, 'line-width': mainWidth(0) }, roads(MAIN), round),
    layer('buildings', 'fill-extrusion', 'building', {
      'fill-extrusion-color': buildingColour(C), 'fill-extrusion-height': rise('render_height', 5), 'fill-extrusion-base': rise('render_min_height', 0),
    }, ['!=', ['get', 'hide_3d'], true], { minzoom: 14 }),
  ];
  if (base.glyphs) {
    const ink = { 'text-color': C.text, 'text-halo-color': C.halo, 'text-halo-width': 1.6 };
    const name = (size, more) => ({ 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Bold'], 'text-size': size, ...more });
    layers.push(
      layer('street-names', 'symbol', 'transportation_name', ink, isClass([...MAIN, ...STREETS]), { minzoom: 14.5, layout: name(12.5, { 'symbol-placement': 'line', 'symbol-spacing': 320 }) }),
      layer('water-names', 'symbol', 'water_name', ink, null, { layout: name(13, { 'text-max-width': 7 }) }),
      layer('place-names', 'symbol', 'place', ink, isClass(['city', 'town', 'village', 'suburb', 'quarter', 'neighbourhood']), { maxzoom: 15.2, layout: name(14, { 'text-max-width': 8 }) }),
    );
  }
  return {
    version: 8, sources: { [source]: tiles }, ...(base.glyphs && { glyphs: base.glyphs }),
    light: { anchor: 'viewport', color: '#ffffff', intensity: C.light, position: [1.3, 210, 35] }, layers,
  };
}

// The little trees that repeat across parks and woods.
export function addTrees(map, night = false) {
  if (map.hasImage('trees')) return;
  const size = 64;
  const canvas = Object.assign(document.createElement('canvas'), { width: size * 2, height: size * 2 });
  const g = canvas.getContext('2d');
  g.scale(2, 2);
  const dot = (x, y, r, fill) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const [dark, mid, light] = (night ? NIGHT : DAY).tree;
  for (const [x, y, r] of [[14, 14, 7], [44, 10, 5.5], [32, 34, 7.5], [10, 48, 5.5], [52, 50, 7]]) {
    dot(x + 1, y + 2.5, r, dark); dot(x, y, r, mid); dot(x - r * 0.28, y - r * 0.3, r * 0.45, light);
  }
  map.addImage('trees', g.getImageData(0, 0, size * 2, size * 2), { pixelRatio: 2 });
}
