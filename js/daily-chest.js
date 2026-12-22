// The daily chest: finish four of today's daily quests to open it.
import { dayKey } from './util.js';
import { allQuests } from './quests.js';
import { rollItem } from './progress.js';

const GOAL = 4;
export const CHEST_COINS = 25;
export function chestNow(state) {
  const quests = allQuests(state).filter((q) => q.tier === 'daily');
  const done = quests.filter((q) => state.completed[q.id]);
  const goal = Math.min(GOAL, quests.length);
  const opened = state.dayChest === dayKey();
  return { goal, done: Math.min(done.length, goal), opened, ready: !opened && goal > 0 && done.length >= goal, quests: [...done, ...quests.filter((q) => !state.completed[q.id])].slice(0, goal) };
}
// Returns the item found, or null if it can't be opened.
export function openChest(state) {
  if (!chestNow(state).ready) return null;
  state.dayChest = dayKey();
  const item = rollItem();
  state.items[item] = (state.items[item] || 0) + 1;
  state.coins += CHEST_COINS;
  return item;
}
