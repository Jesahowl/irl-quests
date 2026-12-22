// A walk that joins three nearby quests, for extra coins when you finish them all. No screens in here.
import { haversine, dayKey } from './util.js';
import { allQuests, findQuest } from './quests.js';

export const ROUTE_COINS = 30;
const STOPS = 3;
const LOOK_AT = 8; // the closest quests to choose from
const NEAR_M = 80; // closer than this and you're already there
const FAR_M = 2500;
const STREETS = 1.3; // streets are longer than a straight line by about this much
const NICE_M = 1800; // the length to aim for
const MAX_M = 6000;

const path = (points) => points.slice(1).reduce((n, p, i) => n + haversine(points[i], p), 0);
const orders = (list) => (list.length < 2 ? [list] : list.flatMap((x, i) => orders([...list.slice(0, i), ...list.slice(i + 1)]).map((o) => [x, ...o])));

// Up to four walks, the nicest length first. Each has its stops in the shortest order.
export function planWalks(state, pos) {
  if (!pos) return [];
  const near = allQuests(state).filter((q) => q.lat != null && !state.completed[q.id])
    .map((q) => ({ q, m: haversine(pos, q) })).filter((x) => x.m > NEAR_M && x.m < FAR_M)
    .sort((a, b) => a.m - b.m).slice(0, LOOK_AT).map((x) => x.q);
  const plans = [];
  for (let a = 0; a < near.length; a++) for (let b = a + 1; b < near.length; b++) for (let c = b + 1; c < near.length; c++) {
    const best = orders([near[a], near[b], near[c]]).map((stops) => ({ stops, m: path([pos, ...stops]) * STREETS })).sort((x, y) => x.m - y.m)[0];
    if (best.m <= MAX_M) plans.push(best);
  }
  plans.sort((x, y) => Math.abs(x.m - NICE_M) - Math.abs(y.m - NICE_M));
  const shared = (x, y) => x.stops.filter((q) => y.stops.includes(q)).length;
  const picked = [];
  for (const p of plans) if (picked.length < 4 && picked.every((x) => shared(x, p) < STOPS - 1)) picked.push(p);
  return picked.length > 1 ? picked : plans.slice(0, 4);
}

export function startRoute(state, plan, pos) {
  state.route = { day: dayKey(), ids: plan.stops.map((q) => q.id), from: { lat: pos.lat, lng: pos.lng } };
}

// The walk you're on, or null: { stops: [{ quest, done }], next, points }. Quests change at midnight, and the walk ends with them.
export function routeNow(state) {
  const r = state.route;
  if (!r || r.day !== dayKey()) return null;
  const stops = r.ids.map((id) => ({ quest: findQuest(state, id), done: !!state.completed[id] }));
  if (stops.some((s) => !s.quest)) return null;
  const ahead = stops.filter((s) => !s.done).map((s) => s.quest);
  const last = stops.filter((s) => s.done).sort((a, b) => state.completed[b.quest.id] - state.completed[a.quest.id])[0];
  return { stops, next: ahead[0] || null, points: [last?.quest || r.from, ...ahead] };
}
