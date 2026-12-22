// Card stats and the rules of a duel. No screens here (see duel.js), so the rules can be tested on their own.
import { RARITIES } from './progress.js';

export const STATS = [{ id: 'wild', name: 'Wild' }, { id: 'smart', name: 'Smart' }, { id: 'fun', name: 'Fun' }];
const IDS = STATS.map((s) => s.id);
const MAX = 10;

// ---------- Stats ----------
// The place decides which stat is best, second and lowest. Places not listed are all-rounders: the same in all three.
const [W, S, F] = IDS;
const ORDER = {
  nature: [W, S, F], view: [W, S, F], beach: [W, F, S], dogs: [W, F, S], zoo: [W, F, S],
  museum: [S, F, W], library: [S, F, W], bookbox: [S, F, W], art: [S, F, W], history: [S, W, F],
  food: [F, S, W], local: [F, S, W], cinema: [F, S, W], arcade: [F, S, W], bowling: [F, S, W],
  playground: [F, W, S], skate: [F, W, S], sport: [F, W, S],
};
// Cards from early versions don't say which place they came from, only the kind of quest.
const ORDER_BY_CAT = { nature: ORDER.nature, local: ORDER.local, fun: ORDER.cinema, sport: ORDER.sport, animal: ORDER.dogs };
// Rarity decides how high the stats go.
const LEVELS = { common: [6, 3, 2], uncommon: [7, 4, 2], rare: [8, 5, 3], epic: [9, 6, 4], legendary: [10, 7, 5] };
const ALL_ROUND = { common: 4, uncommon: 5, rare: 6, epic: 7, legendary: 8 };

// Worked out from the card each time, so cards earned before duels existed have stats too.
export function statsOf(card) {
  const rarity = LEVELS[card.rarity] ? card.rarity : 'common';
  const order = card.pin ? ORDER[card.pin] : ORDER_BY_CAT[card.cat];
  const stats = Object.fromEntries(IDS.map((id) => [id, order ? LEVELS[rarity][order.indexOf(id)] : ALL_ROUND[rarity]]));
  if (card.photo || card.photoKey) { // cards from when the game had photos keep their extra point
    const best = (order || IDS).find((id) => stats[id] < MAX);
    stats[best]++;
  }
  return stats;
}
export const powerOf = (card) => IDS.reduce((n, id) => n + statsOf(card)[id], 0);
export const teamPower = (cards) => cards.reduce((n, c) => n + powerOf(c), 0);

// ---------- Duel ----------
export const HAND = 5;
export const PLACES = STATS.length;

// Who wins a place: 1 for card a, -1 for card b, 0 if tied. When the numbers match, the less rare card wins.
const rank = (c) => RARITIES.findIndex((r) => r.id === c.rarity);
export function winnerAt(id, a, b) {
  return Math.sign(statsOf(a)[id] - statsOf(b)[id] || rank(b) - rank(a));
}
// a and b: a card for each stat id.
export function scoreOf(a, b, ids = IDS) {
  const results = ids.map((id) => winnerAt(id, a[id], b[id]));
  return { you: results.filter((r) => r > 0).length, rival: results.filter((r) => r < 0).length };
}

// ---------- Rivals ----------
// strength: their team's power next to yours. slip: how much guesswork goes into where they put their cards.
export const RIVALS = [
  { id: 'pip', name: 'Pip', sticker: 'penguin', colour: '#1c7a3e', level: 'Easy', strength: 0.88, slip: 14 },
  { id: 'hoot', name: 'Professor Hoot', sticker: 'owl', colour: '#1f5fd0', level: 'Even match', strength: 1, slip: 3 },
  { id: 'stripes', name: 'Stripes', sticker: 'tiger', colour: '#b3261e', level: 'Hard', strength: 1.12, slip: 0 },
];
const RIVAL_CARDS = [
  ['nature', 'Leaf hunt'], ['view', 'Hilltop view'], ['beach', 'Beach day'], ['dogs', 'Dog park'], ['zoo', 'Zoo day'],
  ['museum', 'Museum trip'], ['library', 'Bookworm'], ['bookbox', 'Book swap'], ['art', 'Mural hunt'], ['history', 'Old tower'],
  ['food', 'Noodle bar'], ['local', 'Coffee run'], ['cinema', 'Movie night'], ['arcade', 'High score'], ['bowling', 'Strike!'],
  ['playground', 'Big slide'], ['skate', 'Skate park'], ['sport', 'Match day'], ['mystery', 'Mystery box'],
];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// A hand whose power is as close as it gets to the rival's strength.
export function rivalHand(rival, yourPower, size = HAND) {
  const target = yourPower * rival.strength;
  const lowest = powerOf({ pin: 'nature', rarity: 'common' });
  const highest = powerOf({ pin: 'nature', rarity: 'legendary' });
  const typical = ((target / size - lowest) / (highest - lowest)) * (RARITIES.length - 1);
  let best = null;
  for (let i = 0; i < 40; i++) {
    const pool = RIVAL_CARDS.slice();
    const hand = Array.from({ length: size }, () => {
      const [pin, title] = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      const r = Math.round(typical + (Math.random() - 0.5) * 2.6);
      return { pin, title, rarity: RARITIES[Math.max(0, Math.min(RARITIES.length - 1, r))].id };
    });
    const off = Math.abs(teamPower(hand) - target);
    if (!best || off < best.off) best = { hand, off };
  }
  return best.hand;
}

// Every way to put three cards of a hand on the three places.
export function layouts(hand) {
  const out = [];
  for (const a of hand) for (const b of hand) for (const c of hand) if (a !== b && b !== c && a !== c) out.push({ [W]: a, [S]: b, [F]: c });
  return out;
}
export function rivalLayout(rival, hand) {
  const value = (l) => IDS.reduce((n, id) => n + statsOf(l[id])[id], 0) + Math.random() * (rival.slip + 0.5);
  return layouts(hand).map((l) => [value(l), l]).reduce((x, y) => (y[0] > x[0] ? y : x))[1];
}
// One of the rival's cards is on show from the start, so there's something to plan around.
export const openPlace = () => pick(IDS);
