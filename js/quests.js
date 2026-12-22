// Quest generation: real nearby places from OpenStreetMap (Overpass API),
// with "mystery spot" pins as a fallback, plus anywhere-quests.
import { seeded, pick, shuffle, offset, haversine, dayKey, weekKey } from './util.js';

// color is for tints and icons; deep is dark enough to carry white text (quest pop-up).
export const CATS = {
  explore: { label: 'Explore', icon: '🧭', color: '#2f7cf6', deep: '#1f5fd0' },
  nature: { label: 'Nature', icon: '🌿', color: '#30b158', deep: '#1c7a3e' },
  local: { label: 'Local', icon: '☕', color: '#e8890c', deep: '#a14f00' },
  fun: { label: 'Fun', icon: '🎳', color: '#ff375f', deep: '#c81e4a' },
  sport: { label: 'Sport', icon: '⚽', color: '#0a9396', deep: '#0a6f73' },
  animal: { label: 'Animals', icon: '🐾', color: '#a0522d', deep: '#8a4518' },
  mystery: { label: 'Mystery', icon: '❓', color: '#a23cf0', deep: '#6d28c9' },
  deed: { label: 'Good deed', icon: '💛', color: '#e5484d', deep: '#c12f38' },
  sky: { label: 'Sky', icon: '⛅', color: '#0a84c6', deep: '#0a5c94' },
  photo: { label: 'Spot it', icon: '🔎', color: '#5b4cf5', deep: '#4a3be0' },
};

export const COMPLETE_RADIUS_M = 60; // how close you need to be to a pin

// Daily themes. Each day (same for every player) a few themes are "in season",
// and quests are drawn from those places only, so the map changes day to day.
export const THEMES = {
  outdoors: { label: 'Outdoors', icon: '🌳' },
  local: { label: 'Eat & shop local', icon: '🍜' },
  culture: { label: 'Art & history', icon: '🏛' },
  views: { label: 'Views & walks', icon: '🌄' },
  play: { label: 'Play', icon: '🛝' },
  sport: { label: 'Sport', icon: '⚽' },
  animals: { label: 'Animals', icon: '🐾' },
  books: { label: 'Books', icon: '📚' },
};
const THEMES_PER_DAY = 3;

// Place types. pin = sticker name on the map (icons/pins/<pin>.svg),
// cat = broad category (labels, XP bonuses), theme = daily rotation group.
const NOBRAND = '[!"brand"]';
const PLACES = [
  { type: 'Parks', pin: 'nature', cat: 'nature', theme: 'outdoors', icon: '🌿', fallback: 'a local park',
    q: ['["leisure"~"^(park|garden|nature_reserve)$"]', '["natural"="wood"]'],
    match: (t) => ['park', 'garden', 'nature_reserve'].includes(t.leisure) || t.natural === 'wood',
    titles: ['Find something blooming in {n}', 'Spot a bird at {n}', 'Find the biggest tree in {n}', 'Leaf hunt at {n}'],
    desc: 'Check in at {n}. Look for the most surprising living thing there.' },
  { type: 'Beaches', pin: 'beach', cat: 'nature', theme: 'outdoors', icon: '🏖', fallback: 'the beach',
    q: ['["natural"="beach"]'], match: (t) => t.natural === 'beach',
    titles: ['Toes in the sand at {n}', 'Beach day: {n}', 'Shell hunt at {n}'],
    desc: 'Check in at {n}. Walk the waterline and look for a shell.' },
  { type: 'Cafés', pin: 'local', cat: 'local', theme: 'local', icon: '☕', fallback: 'a local café',
    q: ['["amenity"~"^(cafe|ice_cream)$"]' + NOBRAND, '["shop"="bakery"]' + NOBRAND, '["amenity"="bakery"]'],
    match: (t) => ['cafe', 'bakery', 'ice_cream'].includes(t.amenity) || t.shop === 'bakery',
    titles: ['Treat yourself at {n}', 'Coffee run: {n}', 'Support local: {n}'],
    desc: 'Check in at {n} and grab something small. Local quests help the places that make your area yours.' },
  { type: 'Local shops', pin: 'local', cat: 'local', theme: 'local', icon: '🛍', fallback: 'a local shop',
    q: ['["shop"~"^(books|gift|art|music)$"]' + NOBRAND, '["amenity"="marketplace"]'],
    match: (t) => ['books', 'gift', 'art', 'music'].includes(t.shop) || t.amenity === 'marketplace',
    titles: ['Browse {n}', 'Find a hidden gem at {n}'],
    desc: 'Check in at {n}. Look for the most interesting thing on the shelves.' },
  { type: 'Food', pin: 'food', cat: 'local', theme: 'local', icon: '🍜', fallback: 'a local eatery',
    q: ['["amenity"~"^(restaurant|food_court)$"]' + NOBRAND, '["amenity"="fast_food"]' + NOBRAND, '["street_vendor"="yes"]'],
    match: (t) => ['restaurant', 'fast_food', 'food_court'].includes(t.amenity) || t.street_vendor === 'yes',
    titles: ['Taste test: {n}', 'Try something new at {n}', 'Lunch quest: {n}'],
    desc: 'Check in at {n}. Order something you have never tried.' },
  { type: 'Public art', pin: 'art', cat: 'explore', theme: 'culture', icon: '🎨', fallback: 'a public artwork',
    q: ['["tourism"="artwork"]'], match: (t) => t.tourism === 'artwork',
    titles: ['Art hunt: {n}', 'Find the artwork: {n}'],
    desc: 'Track down {n} and check in. Walk around it and pick your favourite side.' },
  { type: 'History', pin: 'history', cat: 'explore', theme: 'culture', icon: '🏰', fallback: 'a historic spot',
    q: ['["historic"]'], match: (t) => !!t.historic,
    titles: ['History hunt: {n}', 'Uncover {n}'],
    desc: 'Find {n} and check in. Read any plaque while you are there.' },
  { type: 'Museums', pin: 'museum', cat: 'explore', theme: 'culture', icon: '🏛', fallback: 'a museum',
    q: ['["tourism"~"^(museum|gallery)$"]', '["amenity"="arts_centre"]'],
    match: (t) => ['museum', 'gallery'].includes(t.tourism) || t.amenity === 'arts_centre',
    titles: ['Culture stop: {n}', 'Gallery walk: {n}', 'Find your favourite piece at {n}'],
    desc: 'Visit {n} and check in. Pick your favourite piece.' },
  { type: 'Views', pin: 'view', cat: 'explore', theme: 'views', icon: '🌄', fallback: 'a viewpoint',
    q: ['["tourism"="viewpoint"]'], match: (t) => t.tourism === 'viewpoint',
    titles: ['Catch the view at {n}', 'Lookout walk: {n}'],
    desc: 'Walk up to {n} and check in. Stop and take in the view.' },
  { type: 'Libraries', pin: 'library', cat: 'explore', theme: 'books', icon: '📚', fallback: 'the library',
    q: ['["amenity"="library"]'], match: (t) => t.amenity === 'library',
    titles: ['Bookworm: visit {n}'],
    desc: 'Pop into {n} and check in. Look for a book cover that catches your eye.' },
  { type: 'Street libraries', pin: 'bookbox', cat: 'explore', theme: 'books', icon: '📖', fallback: 'a street library',
    q: ['["amenity"="public_bookcase"]'], match: (t) => t.amenity === 'public_bookcase',
    titles: ['Street library: {n}', 'Take a book, leave a book'],
    desc: 'Find {n} and check in. Swap a book if you have one.' },
  { type: 'Fountains', pin: 'explore', cat: 'explore', theme: 'views', icon: '⛲', fallback: 'a fountain',
    q: ['["amenity"="fountain"]'], match: (t) => t.amenity === 'fountain',
    titles: ['Make a wish at {n}'],
    desc: 'Find {n} and check in. Listen to the water for a minute.' },
  { type: 'Playgrounds', pin: 'playground', cat: 'fun', theme: 'play', icon: '🛝', fallback: 'a playground',
    q: ['["leisure"="playground"]'], match: (t) => t.leisure === 'playground',
    titles: ['Swing by {n}', 'Be a kid again at {n}'],
    desc: 'Check in at {n}. One go on the swings is mandatory.' },
  { type: 'Skate parks', pin: 'skate', cat: 'fun', theme: 'play', icon: '🛹', fallback: 'a skate park',
    q: ['["leisure"="skatepark"]', '["sport"="skateboard"]'], match: (t) => t.leisure === 'skatepark' || t.sport === 'skateboard',
    titles: ['Drop in at {n}', 'Skate spot: {n}'],
    desc: 'Check in at {n}. Watch for the best trick.' },
  { type: 'Cinemas', pin: 'cinema', cat: 'fun', theme: 'play', icon: '🎬', fallback: 'a cinema',
    q: ['["amenity"="cinema"]'], match: (t) => t.amenity === 'cinema',
    titles: ['Movie night at {n}', 'Popcorn quest: {n}'],
    desc: 'Check in at {n}. Pick the poster of what you would watch.' },
  { type: 'Arcades', pin: 'arcade', cat: 'fun', theme: 'play', icon: '🕹', fallback: 'an arcade',
    q: ['["leisure"="amusement_arcade"]'], match: (t) => t.leisure === 'amusement_arcade',
    titles: ['High score at {n}', 'Insert coin: {n}'],
    desc: 'Check in at {n}. Try to beat your own score.' },
  { type: 'Bowling', pin: 'bowling', cat: 'fun', theme: 'play', icon: '🎳', fallback: 'a bowling alley',
    q: ['["leisure"="bowling_alley"]'], match: (t) => t.leisure === 'bowling_alley',
    titles: ['Strike! {n}', 'Bowl a frame at {n}'],
    desc: 'Check in at {n}. One strike and you can brag about it.' },
  { type: 'Sports', pin: 'sport', cat: 'sport', theme: 'sport', icon: '⚽', fallback: 'a sports ground',
    q: ['["leisure"~"^(pitch|sports_centre|stadium|track)$"]'],
    match: (t) => ['pitch', 'sports_centre', 'stadium', 'track'].includes(t.leisure),
    titles: ['Kick about at {n}', 'Shoot some hoops at {n}', 'Get moving at {n}'],
    desc: 'Check in at {n} and play something, even for five minutes.' },
  { type: 'Dog parks', pin: 'dogs', cat: 'animal', theme: 'animals', icon: '🐕', fallback: 'a dog park',
    q: ['["leisure"="dog_park"]'], match: (t) => t.leisure === 'dog_park',
    titles: ['Good dogs at {n}', 'Pup patrol: {n}'],
    desc: 'Check in at {n}. Say hello to a good dog (ask the owner first).' },
  { type: 'Zoos', pin: 'zoo', cat: 'animal', theme: 'animals', icon: '🦒', fallback: 'the zoo',
    q: ['["tourism"~"^(zoo|aquarium)$"]'], match: (t) => ['zoo', 'aquarium'].includes(t.tourism),
    titles: ['Wild visit: {n}', 'Animal spotting at {n}'],
    desc: 'Check in at {n}. Find your favourite animal.' },
];
const placeFor = (tags) => PLACES.find((p) => p.match(tags));

// Themes in season for a given day (same for everyone). Pass a Date.
export function themesForDay(d = new Date()) {
  const rng = seeded('themes|' + dayKey(d));
  return shuffle(rng, Object.keys(THEMES)).slice(0, THEMES_PER_DAY);
}
export function themesForWeek(d = new Date()) {
  const rng = seeded('themes|' + weekKey(d));
  return shuffle(rng, Object.keys(THEMES)).slice(0, THEMES_PER_DAY + 1);
}

const MYSTERY = [
  ['Mystery spot', 'Nobody knows what is here. Check in at the pin. Look for the most interesting thing you can see.'],
  ['Uncharted corner', 'Check in at the pin. Look for something you have never noticed before.'],
  ['Hidden cache', 'Something is hidden near this pin. Look for the strangest object nearby.'],
  ['Colour hunt', 'Check in at the pin. Look for something blue.'],
  ['Wanderer’s mark', 'Check in at the pin. Look for a sign, symbol or marking nearby.'],
  ['Green patch', 'Check in at the pin. Find the closest plant or tree.'],
  ['Texture trail', 'Check in at the pin. Find brick, bark or metal and feel it.'],
  ['Look closer', 'Check in at the pin. Look for a tiny detail most people walk past.'],
  ['Street character', 'Check in at the pin. Look for the building with the most character.'],
  ['Number hunt', 'Check in at the pin. Look for a number nearby.'],
];

const ANYWHERE = [
  { cat: 'photo', title: 'Something red', desc: 'Find something bright red.' },
  { cat: 'photo', title: 'Cloud creature', desc: 'Find a cloud that looks like an animal.' },
  { cat: 'photo', title: 'Golden hour', desc: 'Catch a sunrise or a sunset.' },
  { cat: 'photo', title: 'Good dog', desc: 'Say hello to a dog (ask the owner first!).' },
  { cat: 'photo', title: 'Street art', desc: 'Find a mural, sticker or chalk drawing.' },
  { cat: 'photo', title: 'Shadow self', desc: 'Find somewhere interesting to cast your own shadow.' },
  { cat: 'photo', title: 'A door worth opening', desc: 'Find the most interesting door you can.' },
  { cat: 'photo', title: 'Mirror world', desc: 'Find a reflection in a puddle, window or lake.' },
  { cat: 'photo', title: 'Three of a kind', desc: 'Find three of the same thing side by side.' },
  { cat: 'photo', title: 'Tiny world', desc: 'Get really close to something small.' },
  { cat: 'photo', title: 'Funny sign', desc: 'Find a sign with a funny or odd name.' },
  { cat: 'photo', title: 'New flavour', desc: 'Try a food you have never had before.' },
  { cat: 'photo', title: 'Look up', desc: 'Find something above head height that people never notice.' },
  { cat: 'photo', title: 'Old meets new', desc: 'Find an old building next to a new one.' },
  { cat: 'nature', title: 'Wildflower', desc: 'Find a flower growing wild.' },
  { cat: 'nature', title: 'Feathered friend', desc: 'Watch a bird for a minute.' },
  { cat: 'nature', title: 'Bug’s life', desc: 'Find an insect (from a respectful distance).' },
];
const DEEDS = [
  { cat: 'deed', title: 'Litter hero', desc: 'Pick up 5 pieces of litter and bin them.' },
  { cat: 'deed', title: 'Kind note', desc: 'Leave a kind note for someone to find.' },
  { cat: 'deed', title: 'Thank a local', desc: 'Thank someone working in a local shop.' },
  { cat: 'deed', title: 'Plant parent', desc: 'Water a plant (yours, a neighbour’s, or a thirsty street tree).' },
  { cat: 'deed', title: 'Free library', desc: 'Leave a book in a street library or donate one.' },
];

// ---------- Overpass ----------
// One query per place type, each capped, so busy types (restaurants) can't crowd out rare ones.
async function fetchPOIs(center, radius) {
  const around = `(around:${radius},${center.lat},${center.lng})`;
  const q = '[out:json][timeout:20];' + PLACES.map((p) =>
    `(${p.q.map((t) => `nwr${t}${around};`).join('')});out center 40;`).join('');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: 'data=' + encodeURIComponent(q),
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error('Overpass ' + res.status);
    const json = await res.json();
    const seen = new Set();
    return json.elements
      .map((e) => ({ id: `${e.type}/${e.id}`, lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, tags: e.tags || {} }))
      .filter((p) => p.lat != null && p.lng != null && !seen.has(p.id) && seen.add(p.id));
  } finally {
    clearTimeout(timer);
  }
}

export function poiToQuest(rng, poi) {
  const pl = placeFor(poi.tags);
  if (!pl) return null;
  const name = poi.tags.name || pl.fallback;
  const fill = (s) => s.replaceAll('{n}', name);
  return {
    cat: pl.cat, pin: pl.pin, icon: pl.icon, theme: pl.theme, type: pl.type,
    title: fill(pick(rng, pl.titles)),
    desc: fill(pl.desc),
    place: poi.tags.name || null,
    lat: poi.lat, lng: poi.lng, osm: poi.id,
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
  return { cat: 'mystery', pin: 'mystery', icon: '❓', type: 'Mystery', title, desc, lat: p.lat, lng: p.lng, place: null };
}

// Choose places spread out, from the themes in season first, with a mix of
// place types, skipping places used in recent days.
function choosePOIs(rng, pois, center, n, minM, maxM, { themes, exclude = new Set() }) {
  const usable = shuffle(rng, pois.filter((p) => {
    const d = haversine(center, p);
    return d >= minM && d <= maxM && !exclude.has(p.id) && placeFor(p.tags);
  }));
  // Named places first, then in-season themes first.
  usable.sort((a, b) => (b.tags.name ? 1 : 0) - (a.tags.name ? 1 : 0));
  const inSeason = usable.filter((p) => themes.includes(placeFor(p.tags).theme));
  const offSeason = usable.filter((p) => !themes.includes(placeFor(p.tags).theme));
  const chosen = [];
  const perPin = {};
  const take = (list, cap) => {
    for (const p of list) {
      if (chosen.length >= n) return;
      const pin = placeFor(p.tags).pin;
      if ((perPin[pin] || 0) >= cap) continue;
      if (chosen.some((c) => c.id === p.id || haversine(c, p) < 120)) continue;
      chosen.push(p);
      perPin[pin] = (perPin[pin] || 0) + 1;
    }
  };
  take(inSeason, 1); // one of each place type first
  take(inSeason, 2); // then up to 2 of each
  take(inSeason, n); // then any in-season place
  take(offSeason, 1); // only if the area has too few in-season places
  return chosen;
}

let fetchingPois = false;
const KEEP_TAGS = ['name', 'leisure', 'natural', 'amenity', 'shop', 'tourism', 'historic', 'sport', 'street_vendor'];
function compactPOIs(pois) {
  return pois.filter((p) => placeFor(p.tags)).map((p) => ({
    id: p.id, lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6),
    tags: Object.fromEntries(KEEP_TAGS.filter((k) => p.tags[k] != null).map((k) => [k, p.tags[k]])),
  }));
}

// Build (or reuse) the quest set for today / this week around the player.
export async function ensureQuests(state, pos) {
  const today = dayKey();
  const week = weekKey();
  const dKey = 'day:' + today;
  const wKey = 'week:' + week;
  const needDay = !state.anchors[dKey] || (pos && haversine(state.anchors[dKey], pos) > 4000);
  const needWeek = !state.anchors[wKey] || (pos && haversine(state.anchors[wKey], pos) > 8000);
  if (pos && !needDay && !needWeek && !state.anchors[dKey].pois && !fetchingPois) {
    // Today's quests were made before nearby finds existed: fetch places once, keep the quests.
    fetchingPois = true;
    try {
      const pois = await fetchPOIs(state.anchors[dKey], 2600);
      state.anchors[dKey].pois = compactPOIs(pois);
      return true;
    } catch (e) { console.warn('POI fetch failed', e); } finally { fetchingPois = false; }
    return false;
  }
  if (!pos || (!needDay && !needWeek)) return false;

  // Drop anchors from old periods.
  for (const k of Object.keys(state.anchors)) if (k !== dKey && k !== wKey) delete state.anchors[k];

  let pois = [];
  try { pois = await fetchPOIs(pos, 2600); } catch (e) { console.warn('POI fetch failed, using mystery spots', e); }

  const area = `${pos.lat.toFixed(2)},${pos.lng.toFixed(2)}`;
  // Places used in the last week aren't repeated, so the map keeps changing.
  state.recentPlaces = (state.recentPlaces || []).filter((r) => Date.now() - r.ts < 7 * 86400000);
  const recent = new Set(state.recentPlaces.map((r) => r.id));
  const remember = (qs) => qs.forEach((q) => q.osm && state.recentPlaces.push({ id: q.osm, ts: Date.now() }));

  if (needDay) {
    const rng = seeded(`${today}|${area}|${state.player?.name || ''}`);
    const weekIds = new Set((state.anchors[wKey]?.quests || []).map((q) => q.osm).filter(Boolean));
    const picked = choosePOIs(rng, pois, pos, 6, 120, 1300, { themes: themesForDay(), exclude: new Set([...recent, ...weekIds]) });
    const located = picked.map((p) => poiToQuest(rng, p));
    remember(located);
    while (located.length < 6) located.push(mysteryQuest(rng, pos, 200, 900, located));
    located.push(mysteryQuest(rng, pos, 250, 800, located));
    const anywhere = shuffle(rng, ANYWHERE).slice(0, 3);
    anywhere.push(pick(rng, DEEDS));
    const quests = [
      ...located.map((q, i) => ({ ...q, id: `${dKey}:${area}:L${i}`, tier: 'daily', xp: q.cat === 'mystery' ? 60 : 50 })),
      ...anywhere.map((q, i) => ({ ...q, id: `${dKey}:G${i}`, tier: 'global', xp: q.cat === 'deed' ? 60 : 40 })),
    ];
    // Keep today's nearby places (compact) so off-theme ones can pop up when you're close.
    state.anchors[dKey] = { lat: pos.lat, lng: pos.lng, quests, pois: compactPOIs(pois) };
  }

  if (needWeek) {
    const rng = seeded(`${week}|${area}`);
    const dayIds = new Set((state.anchors[dKey]?.quests || []).map((q) => q.osm).filter(Boolean));
    const picked = choosePOIs(rng, pois, pos, 3, 900, 2600, { themes: themesForWeek(), exclude: dayIds });
    const located = picked.map((p) => poiToQuest(rng, p));
    remember(located);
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
  // Sky quests close when the weather or the hour moves on, unless you finished them.
  const d = (state.anchors['day:' + dayKey()]?.quests || []).filter((q) => !q.until || q.until > Date.now() || state.completed[q.id]);
  const w = state.anchors['week:' + weekKey()]?.quests || [];
  return [...d, ...w];
}

// Quests made before photos left the game are saved with photo wording: bring them up to date.
export function updateOldQuests(state) {
  const now = Object.fromEntries([...ANYWHERE, ...DEEDS].map((q) => [q.title, q.desc]));
  for (const { quests = [] } of Object.values(state.anchors)) {
    for (const q of quests) q.desc = (q.lat == null && now[q.title]) || q.desc.replace(/\s*Photo bonus: [^.]+\./, '');
  }
}

export function findQuest(state, id) { return allQuests(state).find((q) => q.id === id); }

// Filter label for any quest (older saved quests may lack a type).
export function questType(q) {
  if (q.type) return q.type;
  if (q.lat == null) return q.cat === 'deed' ? 'Good deeds' : 'Spot it';
  return CATS[q.cat]?.label || 'Other';
}

// ---------- Nearby finds ----------
// Places outside today's themes still show up once you're within 1 km of them.
export const NEARBY_M = 1000;
const NEARBY_MAX_OPEN = 6; // at most this many open nearby finds around you at once
export function revealNearby(state, pos) {
  const dKey = 'day:' + dayKey();
  const anchor = state.anchors[dKey];
  if (!anchor?.pois || !pos) return false;
  const today = themesForDay();
  const used = new Set(allQuests(state).map((q) => q.osm).filter(Boolean));
  const near = (q) => haversine(pos, q) <= NEARBY_M;
  const open = anchor.quests.filter((q) => q.nearby && !state.completed[q.id] && near(q));
  if (open.length >= NEARBY_MAX_OPEN) return false;
  const perPin = {};
  open.forEach((q) => (perPin[q.pin] = (perPin[q.pin] || 0) + 1));
  const candidates = anchor.pois
    .filter((p) => !used.has(p.id) && near(p) && !today.includes(placeFor(p.tags)?.theme))
    .sort((a, b) => (b.tags.name ? 1 : 0) - (a.tags.name ? 1 : 0) || haversine(pos, a) - haversine(pos, b));
  let added = 0;
  for (const p of candidates) {
    if (open.length + added >= NEARBY_MAX_OPEN) break;
    const q = poiToQuest(seeded(dKey + p.id), p);
    if (!q || (perPin[q.pin] || 0) >= 2) continue;
    if (anchor.quests.some((x) => x.lat != null && haversine(x, p) < 80)) continue;
    perPin[q.pin] = (perPin[q.pin] || 0) + 1;
    anchor.quests.push({ ...q, id: `${dKey}:N:${p.id}`, tier: 'daily', xp: 50, nearby: true });
    added++;
  }
  return added > 0;
}
