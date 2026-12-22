// The weekly walking goal: 10 km from Monday to Sunday pays coins, once a week.
import { dayKey, weekKey, fmtDist } from './util.js';
import { sticker, coinPill } from './looks.js';

export const GOAL_M = 10000;
export const GOAL_COINS = 50;
const KEEP_DAYS = 14;

// Today so far still counts for walks from before each day was kept.
const daysOf = (state) => (state.walk.days ??= state.walk.day ? { [state.walk.day]: state.walk.todayM } : {});
function thisWeek(state) {
  const days = daysOf(state);
  const monday = new Date();
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(monday); d.setDate(d.getDate() + i); const key = dayKey(d); return { date: d, key, m: days[key] || 0 }; });
}
const total = (week) => week.reduce((n, d) => n + d.m, 0);

// Adds a walk. Returns true if it just reached the goal; the coins are paid here.
export function walkWeek(state, metres) {
  const days = daysOf(state);
  const today = dayKey();
  days[today] = (days[today] || 0) + metres;
  const keys = Object.keys(days).sort();
  keys.slice(0, -KEEP_DAYS).forEach((k) => delete days[k]);
  if (state.walk.goalWeek === weekKey() || total(thisWeek(state)) < GOAL_M) return false;
  state.walk.goalWeek = weekKey();
  state.coins += GOAL_COINS;
  return true;
}

// The card in the Journal.
export function weekGoalHTML(state) {
  const week = thisWeek(state);
  const m = total(week);
  const done = state.walk.goalWeek === weekKey();
  const top = Math.max(3000, ...week.map((d) => d.m)); // a short stroll shouldn't fill the chart
  const today = dayKey();
  const goal = fmtDist(GOAL_M);
  return `<section class="week-goal"><div class="week-top"><div class="week-ring" style="--p:${Math.min(100, (m / GOAL_M) * 100)}%">${sticker('shoe')}</div>
      <div><b>${done ? `${fmtDist(m)} this week` : `${fmtDist(m)} of ${goal}`}</b><p>${done ? 'Goal reached! A new week starts on Monday.' : `${fmtDist(GOAL_M - m)} to go this week`}</p>${done ? '' : coinPill(GOAL_COINS)}</div></div>
    <div class="week-bars">${week.map((d) => `<div class="${d.key === today ? 'now' : ''} ${d.m ? '' : 'none'}" role="img" aria-label="${d.date.toLocaleDateString(undefined, { weekday: 'long' })}, ${fmtDist(d.m)}"><i style="--h:${d.m / top}"></i>${d.key === today ? 'Today' : d.date.toLocaleDateString(undefined, { weekday: 'short' })}</div>`).join('')}</div></section>`;
}
