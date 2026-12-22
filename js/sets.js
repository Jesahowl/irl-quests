// Card sets, and combining three cards into a rarer one. Rules only; the screens are in collection.js.
import { RARITIES, foundCards } from './progress.js';
import { placeSticker } from './looks.js';
import { goods, owns } from './coins.js';
import { powerOf } from './duel-rules.js';

// ---------- Sets ----------
// Any card from a place counts, whatever its rarity. good: a prize from the shop, or its price in coins if you own it already.
export const SETS = [
  { id: 'culture', name: 'Culture club', colour: '#b36b00', pins: ['art', 'history', 'library', 'museum', 'cinema'], good: 'wizard' },
  { id: 'sea', name: 'By the sea', colour: '#1f7fb8', pins: ['beach', 'view', 'food', 'sunset', 'wind'], coins: 150 },
  { id: 'wild', name: 'Out in the wild', colour: '#1c7a3e', pins: ['nature', 'dogs', 'zoo', 'explore', 'rain'], coins: 150 },
  { id: 'games', name: 'Game day', colour: '#c2255c', pins: ['sport', 'bowling', 'arcade', 'skate', 'playground'], good: 'partyhat' },
  { id: 'street', name: 'Good neighbour', colour: '#b3261e', pins: ['deed', 'local', 'bookbox', 'food', 'dogs'], coins: 120 },
  { id: 'sky', name: 'Sky watcher', colour: '#0a5c94', pins: ['sunrise', 'sun', 'cloud', 'sunset', 'moon'], coins: 200 },
  { id: 'treasure', name: 'Treasure hunter', colour: '#7d22cf', pins: ['chest', 'mystery', 'magnifier', 'view', 'history'], good: 'pirate' },
  { id: 'slow', name: 'Slow Sunday', colour: '#8a4b00', pins: ['library', 'local', 'nature', 'beach', 'cloud'], coins: 120 },
];

export const foundPins = (state) => new Set(foundCards(state).map(placeSticker));
export function setsNow(state) {
  const found = foundPins(state);
  return SETS.map((s) => {
    const have = s.pins.filter((p) => found.has(p));
    return { ...s, have, full: have.length === s.pins.length, claimed: !!state.sets[s.id] };
  });
}
export const setsToClaim = (state) => setsNow(state).filter((s) => s.full && !s.claimed);
// What you'd get right now.
export const setPrize = (state, s) => (s.good && !owns(state, s.good) ? { good: goods(s.good) } : { coins: s.coins ?? goods(s.good).price });
export function claimSet(state, s) {
  if (state.sets[s.id]) return null;
  const prize = setPrize(state, s);
  if (prize.good) state.owned.push(prize.good.id); else state.coins += prize.coins;
  state.sets[s.id] = Date.now();
  return prize;
}

// ---------- Combining ----------
export const COMBINE_N = 3;
export const COMBINE_COST = 40;
const IDS = RARITIES.map((r) => r.id);
export const nextRarity = (rarity) => IDS[IDS.indexOf(rarity) + 1] || null;
export const canCombine = (state, rarity) => !!nextRarity(rarity) && state.cards.filter((c) => c.rarity === rarity).length >= COMBINE_N;
// Three to start with: cards outside your duel team first, then places you have several of, then the oldest.
export function sparesOf(state, rarity) {
  const team = new Set(state.duel.team || state.cards.slice().sort((a, b) => powerOf(b) - powerOf(a)).slice(0, 5).map((c) => c.id));
  const count = {};
  state.cards.forEach((c) => { const p = placeSticker(c); count[p] = (count[p] || 0) + 1; });
  return state.cards.filter((c) => c.rarity === rarity)
    .sort((a, b) => team.has(a.id) - team.has(b.id) || count[placeSticker(b)] - count[placeSticker(a)] || a.ts - b.ts)
    .slice(0, COMBINE_N);
}
// The kept card goes up a step. The other two leave your cards but stay in your journal and still count for medals and sets.
export function combine(state, ids, keepId) {
  const cards = ids.map((id) => state.cards.find((c) => c.id === id));
  const keep = cards.find((c) => c?.id === keepId);
  if (!keep || new Set(ids).size !== COMBINE_N || cards.some((c) => c?.rarity !== keep.rarity) || !nextRarity(keep.rarity) || state.coins < COMBINE_COST) return null;
  const used = cards.filter((c) => c !== keep);
  state.coins -= COMBINE_COST;
  state.cards = state.cards.filter((c) => !used.includes(c));
  state.spent.push(...used);
  if (state.duel.team) state.duel.team = state.duel.team.filter((id) => !used.some((c) => c.id === id));
  keep.rarity = nextRarity(keep.rarity);
  return keep;
}
