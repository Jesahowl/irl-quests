// Quest generation: real nearby places from OpenStreetMap (Overpass API),
// with "mystery spot" pins as a fallback, plus anywhere-quests.
import { seeded, pick, shuffle, offset, haversine, dayKey, weekKey } from './util.js';

export const CATS = {
  explore: { label: 'Explore', icon: '🧭', color: '#2f7cf6' },
  nature: { label: 'Nature', icon: '🌿', color: '#30b158' },
  local: { label: 'Local', icon: '☕', color: '#e8890c' },
  mystery: { label: 'Mystery', icon: '❓', color: '#a23cf0' },
  deed: { label: 'Good deed', icon: '💛', color: '#e5484d' },
  photo: { label: 'Photo', icon: '📸', color: '#5b4cf5' },
};

export const COMPLETE_RADIUS_M = 60; // how close you need to be to a pin

const POI_TEMPLATES = [
  { match: (t) => ['park', 'garden', 'nature_reserve'].includes(t.leisure) || t.natural === 'wood',
    cat: 'nature', fallback: 'a local park',
    titles: ['Find something blooming in {n}', 'Spot a bird at {n}', 'Find the biggest tree in {n}', 'Leaf hunt at {n}'],
    desc: 'Head to {n} and photograph the living thing you find. Nature cards are the prettiest in your binder.' },
  { match: (t) => ['cafe', 'bakery', 'ice_cream'].includes(t.amenity) || t.shop === 'bakery',
    cat: 'local', fallback: 'a local café',
    titles: ['Treat yourself at {n}', 'Coffee run: {n}', 'Support local: {n}'],
    desc: 'Grab something small at {n} and snap it. Local quests help the places that make your area yours.' },
  { match: (t) => ['books', 'gift', 'art', 'music'].includes(t.shop) || t.amenity === 'marketplace',
    cat: 'local', fallback: 'a local shop',
    titles: ['Browse {n}', 'Find a hidden gem at {n}'],
    desc: 'Visit {n} and photograph the most interesting thing on the shelves.' },
  { match: (t) => t.tourism === 'artwork',
    cat: 'explore', fallback: 'a public artwork',
    titles: ['Art hunt: {n}', 'Find the artwork: {n}'],
    desc: 'Track down {n} and get a photo of it. Bonus points for a creative angle.' },
  { match: (t) => !!t.historic,
    cat: 'explore', fallback: 'a historic spot',
    titles: ['History hunt: {n}', 'Uncover {n}'],
    desc: 'Find {n} and photograph it. Read any plaque while you are there.' },
  { match: (t) => t.tourism === 'viewpoint',
    cat: 'explore', fallback: 'a viewpoint',
    titles: ['Catch the view at {n}'],
    desc: 'Get to {n} and capture the view.' },
  { match: (t) => t.amenity === 'library',
    cat: 'explore', fallback: 'the library',
    titles: ['Bookworm: visit {n}'],
    desc: 'Pop into {n} and photograph a book cover that catches your eye.' },
  { match: (t) => t.amenity === 'fountain',
    cat: 'explore', fallback: 'a fountain',
    titles: ['Make a wish at {n}'],
    desc: 'Find {n} and photograph the water.' },
];

const MYSTERY = [
  ['Mystery spot', 'Nobody knows what is here. Walk to the pin and photograph the most interesting thing you can see.'],
  ['Uncharted corner', 'Walk to the pin and photograph something you have never noticed before.'],
  ['Hidden cache', 'Something is hidden near this pin. Photograph the strangest object nearby.'],
  ['Colour hunt', 'Walk to the pin and photograph something blue.'],
  ['Wanderer’s mark', 'Find the pin and photograph a sign, symbol or marking nearby.'],
  ['Green patch', 'Walk to the pin and photograph the closest plant or tree.'],
  ['Texture trail', 'At the pin, get a close-up of an interesting texture: brick, bark, metal.'],
  ['Look closer', 'At the pin, photograph a tiny detail most people walk past.'],
  ['Street portrait', 'Photograph the most characterful building at the pin.'],
  ['Number hunt', 'At the pin, photograph a number you can find (house, sign, plate).'],
];

const ANYWHERE = [
  { cat: 'photo', title: 'Something red', desc: 'Find and photograph something bright red.' },
  { cat: 'photo', title: 'Cloud creature', desc: 'Photograph a cloud that looks like an animal.' },
  { cat: 'photo', title: 'Golden hour', desc: 'Catch a sunrise or a sunset.' },
  { cat: 'photo', title: 'Good dog', desc: 'Photograph a dog (ask the owner first!).' },
  { cat: 'photo', title: 'Street art', desc: 'Find a mural, sticker or chalk drawing.' },
  { cat: 'photo', title: 'Shadow self', desc: 'Photograph your own shadow somewhere interesting.' },
  { cat: 'photo', title: 'A door worth opening', desc: 'Find the most interesting door you can.' },
  { cat: 'photo', title: 'Mirror world', desc: 'Photograph a reflection in a puddle, window or lake.' },
  { cat: 'photo', title: 'Three of a kind', desc: 'Find three of the same thing in one shot.' },
  { cat: 'photo', title: 'Tiny world', desc: 'Get really close to something small.' },
  { cat: 'photo', title: 'Funny sign', desc: 'Find a sign with a funny or odd name.' },
  { cat: 'photo', title: 'New flavour', desc: 'Try a food you have never had before.' },
  { cat: 'photo', title: 'Look up', desc: 'Photograph something above head height that people never notice.' },
  { cat: 'photo', title: 'Old meets new', desc: 'Get an old building and a new one in the same shot.' },
  { cat: 'nature', title: 'Wildflower', desc: 'Photograph a flower growing wild.' },
  { cat: 'nature', title: 'Feathered friend', desc: 'Photograph a bird.' },
  { cat: 'nature', title: 'Bug’s life', desc: 'Find an insect (from a respectful distance).' },
];
const DEEDS = [
  { cat: 'deed', title: 'Litter hero', desc: 'Pick up 5 pieces of litter and bin them. Photograph your haul.' },
  { cat: 'deed', title: 'Kind note', desc: 'Leave a kind note for someone and photograph it before you do.' },
  { cat: 'deed', title: 'Thank a local', desc: 'Thank someone working in a local shop. Photograph the shop front.' },
  { cat: 'deed', title: 'Plant parent', desc: 'Water a plant (yours, a neighbour’s, or a thirsty street tree).' },
  { cat: 'deed', title: 'Free library', desc: 'Leave a book in a street library or donate one.' },
];

// ---------- Overpass ----------
async function fetchPOIs(center, radius) {
  const tags = [
    '["leisure"~"^(park|garden|nature_reserve)$"]',
    '["amenity"~"^(cafe|bakery|ice_cream|library|fountain|marketplace)$"]',
    '["shop"~"^(books|gift|art|music|bakery)$"]',
    '["tourism"~"^(artwork|viewpoint)$"]',
    '["historic"]',
  ];
  const parts = tags.map((t) => `nwr${t}(around:${radius},${center.lat},${center.lng});`).join('');
  const q = `[out:json][timeout:15];(${parts});out center 200;`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: 'data=' + encodeURIComponent(q),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error('Overpass ' + res.status);
    const json = await res.json();
    return json.elements
      .map((e) => ({
        id: `${e.type}/${e.id}`,
        lat: e.lat ?? e.center?.lat,
        lng: e.lon ?? e.center?.lon,
        tags: e.tags || {},
      }))
      .filter((p) => p.lat != null && p.lng != null);
  } finally {
    clearTimeout(timer);
  }
}

function poiToQuest(rng, poi) {
  const tpl = POI_TEMPLATES.find((t) => t.match(poi.tags));
  if (!tpl) return null;
  const name = poi.tags.name || tpl.fallback;
  const fill = (s) => s.replaceAll('{n}', name);
  return {
    cat: tpl.cat,
    title: fill(pick(rng, tpl.titles)),
    desc: fill(tpl.desc),
    place: poi.tags.name || null,
    lat: poi.lat,
    lng: poi.lng,
    osm: poi.id,
  };
}

// Mystery pins: spread around the player, each with a different prompt.
function mysteryQuest(rng, center, minM, maxM, existing = []) {
  let p = null;
  for (let tries = 0; tries < 30; tries++) {
    p = offset(center, minM + rng() * (maxM - minM), rng() * 360);
    if (existing.every((e) => e.lat == null || haversine(e, p) > 180)) break;
  }
  const used = new Set(existing.map((e) => e.title));
  const choices = MYSTERY.filter(([t]) => !used.has(t));
  const [title, desc] = pick(rng, choices.length ? choices : MYSTERY);
  return { cat: 'mystery', title, desc, lat: p.lat, lng: p.lng, place: null };
}

// Choose POIs spread out (avoid clustering) within [minM, maxM].
function choosePOIs(rng, pois, center, n, minM, maxM, exclude = new Set()) {
  const inRange = shuffle(rng, pois.filter((p) => {
    const d = haversine(center, p);
    return d >= minM && d <= maxM && !exclude.has(p.id) && POI_TEMPLATES.some((t) => t.match(p.tags));
  }));
  // Prefer named places and category variety.
  inRange.sort((a, b) => (b.tags.name ? 1 : 0) - (a.tags.name ? 1 : 0));
  const chosen = [];
  const catCount = {};
  for (const p of inRange) {
    if (chosen.length >= n) break;
    const tpl = POI_TEMPLATES.find((t) => t.match(p.tags));
    if ((catCount[tpl.cat] || 0) >= Math.ceil(n / 2)) continue;
    if (chosen.some((c) => haversine(c, p) < 120)) continue;
    chosen.push(p);
    catCount[tpl.cat] = (catCount[tpl.cat] || 0) + 1;
  }
  return chosen;
}

// Build (or reuse) the quest set for today / this week around the player.
export async function ensureQuests(state, pos) {
  const today = dayKey();
  const week = weekKey();
  const dKey = 'day:' + today;
  const wKey = 'week:' + week;
  const needDay = !state.anchors[dKey] || (pos && haversine(state.anchors[dKey], pos) > 4000);
  const needWeek = !state.anchors[wKey] || (pos && haversine(state.anchors[wKey], pos) > 8000);
  if (!pos || (!needDay && !needWeek)) return false;

  // Drop anchors from old periods.
  for (const k of Object.keys(state.anchors)) if (k !== dKey && k !== wKey) delete state.anchors[k];

  let pois = [];
  try { pois = await fetchPOIs(pos, 2600); } catch (e) { console.warn('POI fetch failed, using mystery spots', e); }

  const area = `${pos.lat.toFixed(2)},${pos.lng.toFixed(2)}`;

  if (needDay) {
    const rng = seeded(`${today}|${area}|${state.player?.name || ''}`);
    const picked = choosePOIs(rng, pois, pos, 6, 120, 1300);
    const located = picked.map((p) => poiToQuest(rng, p));
    while (located.length < 6) located.push(mysteryQuest(rng, pos, 200, 900, located));
    located.push(mysteryQuest(rng, pos, 250, 800, located));
    const anywhere = shuffle(rng, ANYWHERE).slice(0, 3);
    anywhere.push(pick(rng, DEEDS));
    const quests = [
      ...located.map((q, i) => ({ ...q, id: `${dKey}:${area}:L${i}`, tier: 'daily', xp: q.cat === 'mystery' ? 60 : 50 })),
      ...anywhere.map((q, i) => ({ ...q, id: `${dKey}:G${i}`, tier: 'global', xp: q.cat === 'deed' ? 60 : 40 })),
    ];
    state.anchors[dKey] = { lat: pos.lat, lng: pos.lng, quests };
  }

  if (needWeek) {
    const rng = seeded(`${week}|${area}`);
    const dayIds = new Set((state.anchors[dKey]?.quests || []).map((q) => q.osm).filter(Boolean));
    const picked = choosePOIs(rng, pois, pos, 3, 900, 2600, dayIds);
    const located = picked.map((p) => poiToQuest(rng, p));
    while (located.length < 3) located.push(mysteryQuest(rng, pos, 1000, 2200, located));
    const quests = located.map((q, i) => ({
      ...q, id: `${wKey}:${area}:W${i}`, tier: 'weekly', xp: 150,
      title: q.title, desc: q.desc + ' This is a weekly quest: better card odds.',
    }));
    state.anchors[wKey] = { lat: pos.lat, lng: pos.lng, quests };
  }
  return true;
}

export function allQuests(state) {
  const d = state.anchors['day:' + dayKey()]?.quests || [];
  const w = state.anchors['week:' + weekKey()]?.quests || [];
  return [...d, ...w];
}

export function findQuest(state, id) { return allQuests(state).find((q) => q.id === id); }
