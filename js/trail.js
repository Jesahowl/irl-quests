// Treasure trails: a clue at each stop leads to the next one, with a chest at the last. One new trail a week.
import { dayKey, weekKey, haversine, offset, shuffle, pick, seeded } from './util.js';
import { poiToQuest } from './quests.js';

export const STOPS = 4;
export const HINT_COST = 10;
export const STOP_PRIZE = { coins: 5, xp: 20 };
export const CHEST_PRIZE = { coins: 60, xp: 100 };
export const SEARCH_M = 170; // the circle on the map: the stop is somewhere inside it
const KEEP_DAYS = 7;

// Riddles for each kind of place (the pin name). They never say its name.
const CLUES = {
  nature: ['Green above you, green below, and nobody minds if you walk slow.', 'My tallest residents never move, and drop their coats in autumn.'],
  beach: ['I am where the land gives up, and I keep no footprints overnight.'],
  local: ['A door that opens with a hello, and shelves worth a slow look.', 'Small door, friendly face, and something worth taking home.'],
  food: ['People arrive here hungry and leave happy.', 'Listen for clinking plates and follow the smell.'],
  art: ['Someone made me just to be looked at. So come and look.', 'I never move and I never speak, but I have something to say.'],
  history: ['I have been standing here longer than anyone you know.', 'I remember this street before it had cars.'],
  museum: ['Everything inside me is old, rare or strange, and none of it is for sale.'],
  view: ['Come up here and the whole place gets smaller.', 'I own nothing, but I can see everything.'],
  library: ['A thousand stories live here, and you have to whisper.'],
  bookbox: ['A tiny house where only stories live. Take one, leave one.'],
  explore: ['I dance all day and never leave my pool.'],
  playground: ['What goes up comes down here, usually laughing.'],
  skate: ['Wheels, ramps and brave knees. Listen for the clatter.'],
  cinema: ['It is always night inside me, and everyone faces the same way.'],
  arcade: ['Flashing lights, loud buttons, and someone always wants one more go.'],
  bowling: ['Ten friends stand in a triangle, waiting to be knocked down.'],
  sport: ['White lines tell you where to run.', 'On a good day you can hear the cheering from the next street.'],
  dogs: ['The regulars here have four legs and very good noses.'],
  zoo: ['My neighbours roar, swing and swim, and none of them pay rent.'],
  mystery: ['No sign and no name. Only you know there is something here.', 'X marks the spot, but someone forgot to draw the X.'],
};

const stopFrom = (q, rng) => ({ lat: q.lat, lng: q.lng, pin: q.pin, type: q.type, place: q.place, osm: q.osm || null, clue: pick(rng, CLUES[q.pin] || CLUES.mystery), off: { m: 30 + rng() * 80, deg: rng() * 360 } });

// The next stop: a walk of about 150 to 700 m from the last, not too near the others, named places and new kinds first.
function nextStop(rng, pois, from, chosen, avoid = []) {
  const kinds = new Set(chosen.map((s) => s.pin));
  const used = new Set([...chosen.map((s) => s.osm), ...avoid]);
  const options = shuffle(rng, pois)
    .filter((p) => { const d = haversine(from, p); return !used.has(p.id) && d > 150 && d < 700 && chosen.every((s) => haversine(s, p) > 130); })
    .map((p) => poiToQuest(rng, p)).filter(Boolean);
  const score = (q) => (q.place ? 2 : 0) + (kinds.has(q.pin) ? 0 : 1);
  const best = options.sort((a, b) => score(b) - score(a))[0];
  return best ? stopFrom(best, rng) : stopFrom({ ...offset(from, 220 + rng() * 260, rng() * 360), pin: 'mystery', type: 'Mystery', place: null }, rng);
}
const placesNear = (state) => state.anchors['day:' + dayKey()]?.pois || [];

export const isRunning = (t) => !!t && !t.done && Date.now() - t.started < KEEP_DAYS * 86400000;
// 'ready' to start one, 'running', or 'done' until next week.
export const trailStatus = (state) => (isRunning(state.trail) ? 'running' : state.trail?.done && weekKey(new Date(state.trail.done)) === weekKey() ? 'done' : 'ready');

export function startTrail(state, pos) {
  const rng = seeded(`trail|${Date.now()}`);
  const pois = placesNear(state);
  const stops = [];
  for (let i = 0; i < STOPS; i++) stops.push(nextStop(rng, pois, stops.at(-1) || pos, stops));
  state.trail = { id: `trail:${Date.now().toString(36)}`, started: Date.now(), at: 0, from: { lat: pos.lat, lng: pos.lng }, stops, hint: false, done: 0 };
  return state.trail;
}
// Swap the stop you're looking for, when you can't get to it.
export function swapStop(state, pos) {
  const t = state.trail;
  const rng = seeded(`swap|${Date.now()}`);
  const old = t.stops[t.at];
  t.stops[t.at] = nextStop(rng, placesNear(state), t.stops[t.at - 1] || pos, t.stops.filter((_, i) => i !== t.at), [old.osm]);
  t.hint = false;
}
export const goal = (t) => t.stops[t.at];
export const searchArea = (stop) => ({ ...offset(stop, stop.off.m, stop.off.deg), m: SEARCH_M });

const POINTS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export function direction(a, b) {
  const x = (b.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180);
  return POINTS[Math.round(((Math.atan2(x, b.lat - a.lat) * 180) / Math.PI + 360) / 45) % 8];
}
