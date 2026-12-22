// Coins: what earns them, what they buy, and the streak savers they pay for. No screens in here.
import { dayKey } from './util.js';

// ---------- Earning ----------
const QUEST_COINS = { daily: 10, weekly: 40, global: 5 };
export const questCoins = (q) => (q.cat === 'sky' ? 15 : q.tier === 'trail' ? 0 : QUEST_COINS[q.tier] ?? QUEST_COINS.daily);
export const DUEL_COINS = { pip: 5, hoot: 10, stripes: 20 };
export const WINS_TO_KEEP = 5; // wins against one rival before you keep their prize
// Paid once a day, with the first quest that keeps the streak going.
export const streakCoins = (days) => (days % 7 === 0 ? 50 : 5);

// ---------- The shop ----------
// kind: companion, hat, back (card back), trail, or something you use up (saver, potion).
// rival: won in duels, never sold.
export const GOODS = [
  { id: 'goldpanda', kind: 'companion', name: 'Golden panda', sticker: 'goldpanda', price: 300, colour: '#b36b00', desc: 'A new companion to explore with.' },
  { id: 'snowfox', kind: 'companion', name: 'Snow fox', sticker: 'snowfox', price: 300, colour: '#1f7fb8', desc: 'A new companion to explore with.' },
  { id: 'nightowl', kind: 'companion', name: 'Night owl', sticker: 'nightowl', price: 300, colour: '#4335d6', desc: 'A new companion to explore with.' },
  { id: 'snowtiger', kind: 'companion', name: 'Snow tiger', sticker: 'snowtiger', rival: 'stripes', colour: '#b3261e', desc: 'Won from Stripes in duels.' },
  { id: 'beanie', kind: 'hat', name: 'Beanie', sticker: 'beanie', price: 100, colour: '#c2255c', desc: 'Your companion wears it on the map.' },
  { id: 'partyhat', kind: 'hat', name: 'Party hat', sticker: 'partyhat', price: 100, colour: '#1f7fb8', desc: 'Your companion wears it on the map.' },
  { id: 'cowboy', kind: 'hat', name: 'Ranger hat', sticker: 'cowboy', price: 150, colour: '#a14f00', desc: 'Your companion wears it on the map.' },
  { id: 'pirate', kind: 'hat', name: 'Pirate hat', sticker: 'pirate', price: 150, colour: '#3a3d4b', desc: 'Your companion wears it on the map.' },
  { id: 'wizard', kind: 'hat', name: 'Wizard hat', sticker: 'wizard', price: 200, colour: '#6d28c9', desc: 'Your companion wears it on the map.' },
  { id: 'goldcrown', kind: 'hat', name: 'Gold crown', sticker: 'goldcrown', price: 400, colour: '#b36b00', desc: 'Your companion wears it on the map.' },
  { id: 'mortar', kind: 'hat', name: 'Hoot’s hat', sticker: 'mortar', rival: 'hoot', colour: '#1f5fd0', desc: 'Won from Professor Hoot in duels.' },
  { id: 'night', kind: 'back', name: 'Night sky', sticker: 'star', price: 120, colour: '#7d22cf', desc: 'Shown on face-down cards in your duels.' },
  { id: 'beachday', kind: 'back', name: 'Beach day', sticker: 'beach', price: 120, colour: '#1f7fb8', desc: 'Shown on face-down cards in your duels.' },
  { id: 'gold', kind: 'back', name: 'Pure gold', sticker: 'goldcrown', price: 250, colour: '#b36b00', desc: 'Shown on face-down cards in your duels.' },
  { id: 'ice', kind: 'back', name: 'Ice card back', sticker: 'penguin', rival: 'pip', colour: '#1c7a3e', desc: 'Won from Pip in duels.' },
  { id: 'saver', kind: 'saver', name: 'Streak saver', sticker: 'saver', price: 60, colour: '#1f5fd0', desc: 'Covers a day you miss, so your streak carries on.' },
  { id: 'leaftrail', kind: 'trail', name: 'Leaf trail', sticker: 'leaves', price: 150, colour: '#1c7a3e', desc: 'Leaves fall behind you on the map as you walk.' },
  { id: 'potion', kind: 'potion', name: 'XP Potion', sticker: 'potion', price: 80, colour: '#c2255c', desc: 'Drink it for +75 XP. It goes with your items.' },
];
export const goods = (id) => GOODS.find((g) => g.id === id);
export const MAX_SAVERS = 3;
const USED_UP = ['saver', 'potion'];
export const isUsedUp = (g) => USED_UP.includes(g.kind);
export const owns = (state, id) => state.owned.includes(id);
export const isWorn = (state, g) => (g.kind === 'companion' ? state.player?.avatar === g.id : state.wear[g.kind] === g.id);

// Put it on, or take it off if it's on. A companion only changes when you pick another.
export function wear(state, g) {
  if (g.kind === 'companion') state.player.avatar = g.id;
  else if (isWorn(state, g)) delete state.wear[g.kind];
  else state.wear[g.kind] = g.id;
}
export function canBuy(state, g) {
  return !!g.price && state.coins >= g.price && !owns(state, g.id) && !(g.kind === 'saver' && state.savers >= MAX_SAVERS);
}
export function buy(state, g) {
  if (!canBuy(state, g)) return false;
  state.coins -= g.price;
  if (g.kind === 'saver') state.savers++;
  else if (g.kind === 'potion') state.items.potion = (state.items.potion || 0) + 1;
  else { state.owned.push(g.id); if (!isWorn(state, g)) wear(state, g); }
  return true;
}

// Coins for quests finished before there were coins. Runs once.
export function startCoins(state) {
  state.coins ??= state.cards.reduce((n, c) => n + questCoins(c), 0);
}

// ---------- Streak savers ----------
// Looked at once a day, before anything new counts: savers cover the days missed since the last one,
// if there are enough for all of them and there was a streak (two days or more) to save. Returns the days covered.
export function useSavers(state) {
  const today = dayKey();
  if (state.saverDay === today) return [];
  state.saverDay = today;
  const kept = new Set([...state.activeDays, ...state.savedDays]);
  const missed = [];
  const d = new Date();
  d.setDate(d.getDate() - 1);
  while (!kept.has(dayKey(d))) {
    missed.push(dayKey(d));
    if (missed.length > state.savers) return [];
    d.setDate(d.getDate() - 1);
  }
  d.setDate(d.getDate() - 1);
  if (!missed.length || !kept.has(dayKey(d))) return [];
  state.savers -= missed.length;
  state.savedDays.push(...missed);
  return missed;
}
