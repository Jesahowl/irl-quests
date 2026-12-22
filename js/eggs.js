// Eggs found on walks. They all warm up as you walk, and hatch into coins, a hat or a new companion.
import { GOODS, owns } from './coins.js';
import { sticker } from './looks.js';
import { openPage } from './page.js';
import { $$, fmtDist, uid } from './util.js';

const SPOTS = 4;
const FIND_EVERY_M = 2500;
// hat, companion: chance out of 100. Anything else is coins, and so is a hat or companion once you own them all.
const KINDS = {
  sunny: { name: 'Sunny egg', sticker: 'egg1', colour: '#b36b00', needM: 2000, weight: 50, coins: [15, 30], hat: 8, companion: 0 },
  rainy: { name: 'Rainy egg', sticker: 'egg2', colour: '#1f5fd0', needM: 3000, weight: 35, coins: [25, 45], hat: 15, companion: 3 },
  starry: { name: 'Starry egg', sticker: 'egg3', colour: '#6a2fd0', needM: 5000, weight: 15, coins: [50, 80], hat: 25, companion: 15 },
};
const kindOf = (egg) => KINDS[egg.kind];
const isReady = (egg) => egg.m >= kindOf(egg).needM;
const toGo = (egg) => kindOf(egg).needM - egg.m;
const newEgg = (kind) => ({ id: uid(), kind, m: 0 });
function rollKind() {
  let r = Math.random() * 100;
  for (const [id, k] of Object.entries(KINDS)) { r -= k.weight; if (r < 0) return id; }
  return 'sunny';
}

// Everyone starts with one, so there's something to walk for straight away.
export function startEggs(state) { state.eggs ??= { nest: [newEgg('sunny')], sinceM: 0 }; }
export const eggsReady = (state) => state.eggs.nest.filter(isReady).length;

// Adds a walk. Returns the egg found, if any, and how many just became ready.
export function walkEggs(state, metres) {
  const { eggs } = state;
  const before = eggsReady(state);
  for (const egg of eggs.nest) egg.m = Math.min(kindOf(egg).needM, egg.m + metres);
  const ready = eggsReady(state) - before;
  let found = null;
  eggs.sinceM = Math.min(FIND_EVERY_M, eggs.sinceM + metres);
  if (eggs.sinceM >= FIND_EVERY_M && eggs.nest.length < SPOTS) { // a full nest keeps the next find waiting
    eggs.sinceM = 0;
    const egg = newEgg(rollKind());
    eggs.nest.push(egg);
    found = kindOf(egg);
  }
  return { found, ready };
}

// Opens a ready egg. Returns { egg, good } or { egg, coins }, or null if it can't be opened.
export function hatch(state, id) {
  const egg = state.eggs.nest.find((e) => e.id === id);
  if (!egg || !isReady(egg)) return null;
  state.eggs.nest = state.eggs.nest.filter((e) => e !== egg);
  const k = kindOf(egg);
  const r = Math.random() * 100;
  const want = r < k.companion ? 'companion' : r < k.companion + k.hat ? 'hat' : null;
  const left = GOODS.filter((g) => g.kind === want && g.price && !owns(state, g.id));
  if (left.length) {
    const good = left[Math.floor(Math.random() * left.length)];
    state.owned.push(good.id);
    return { egg: k, good };
  }
  const coins = k.coins[0] + Math.floor(Math.random() * (k.coins[1] - k.coins[0] + 1));
  state.coins += coins;
  return { egg: k, coins };
}

const bar = (egg) => `<div class="pal-bar"><i style="width:${(egg.m / kindOf(egg).needM) * 100}%"></i></div>`;
const far = (egg) => `${fmtDist(egg.m)} of\u00a0${fmtDist(kindOf(egg).needM).replace('.0 ', '\u00a0')}`;
const order = (state) => state.eggs.nest.slice().sort((a, b) => toGo(a) - toGo(b));

// The row on Me.
export function eggRow(state) {
  const [next] = order(state);
  const ready = eggsReady(state);
  return `<button class="group line tap pal-row hue" style="--c:${next ? kindOf(next).colour : '#6a2fd0'}" data-eggs>${sticker(next ? kindOf(next).sticker : 'egg2', next ? '' : 'egg-none')}<div class="row-main"><b>${next ? 'Your eggs' : 'No eggs yet'}</b>${next ? bar(next) : ''}<div class="row-sub">${ready ? `${ready === 1 ? 'One is' : `${ready} are`} ready to hatch` : next ? `${fmtDist(toGo(next))} until the next one hatches` : 'You’ll find them as you walk'}</div></div>${ready ? `<span class="hot-dot">${ready}</span>` : ''}</button>`;
}

export function openEggs(state, { onHatch, closed }, top = true) {
  const [first, ...rest] = order(state);
  const k = first && kindOf(first);
  const ready = first && isReady(first);
  const small = (egg) => { const e = kindOf(egg); return `<div class="hue" style="--c:${e.colour}"><span>${sticker(e.sticker)}</span><b>${e.name}</b>${isReady(egg) ? 'Ready' : far(egg)}${bar(egg)}</div>`; };
  const empty = `<div class="nest-empty"><span>${sticker('egg2', 'egg-none')}</span><b>Empty</b>Found on walks</div>`;
  const cracked = first && first.m / k.needM > 0.75;
  openPage({
    title: 'Your eggs', cls: 'eggs', closed, top, right: `<span class="page-note">${state.eggs.nest.length} of ${SPOTS} spots</span>`,
    html: `<div class="egg-stage hue ${!first ? 'none' : ready ? 'ready' : ''}" style="--c:${k?.colour || '#77758a'}">${first ? `<em>${ready ? 'Ready to hatch' : cracked ? 'Nearly there' : k.name}</em>` : ''}<div>${sticker(k?.sticker || 'egg2', first ? '' : 'egg-none')}${cracked ? '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="M27 53l8-6 5 7 7-8 6 8 7-7 6 6 7-6"/></svg>' : ''}</div></div>
      ${!first ? '<section class="pal-box"><b>Your nest is empty</b><p>Go for a walk and you’ll find an egg along the way.</p></section>'
    : ready ? `<button class="btn dark block egg-go" data-hatch="${first.id}">Hatch the ${k.name.toLowerCase()}</button>`
      : `<section class="pal-box hue" style="--c:${k.colour}"><div class="pal-far"><b>Walk to hatch it</b><span>${far(first)}</span></div>${bar(first)}</section>`}
      <h2>Also in the nest</h2><div class="nest">${rest.map(small).join('')}${empty.repeat(SPOTS - 1 - rest.length)}</div>
      <p class="shop-note">A new companion, a hat or coins could be inside. You find an egg about every ${fmtDist(FIND_EVERY_M)}, and every egg in the nest warms up as you walk.</p>`,
    bind: (root) => $$('[data-hatch]', root).forEach((b) => (b.onclick = () => { b.disabled = true; onHatch(b.dataset.hatch); })),
  });
}

export const hatchedHTML = ({ egg, good, coins }) => `<h1 class="burst-title">It hatched!</h1>
  <div class="burst-main"><div class="loot">${sticker(good?.sticker || 'coin')}</div>
    <p class="burst-text">${good ? `Your ${egg.name.toLowerCase()} had the <b>${good.name}</b> inside. Find it in the shop to ${good.kind === 'companion' ? 'bring it along' : 'wear it'}.` : `Your ${egg.name.toLowerCase()} had <b>${coins} coins</b> inside.`}</p></div>
  <div class="burst-actions"><button class="btn dark block" data-close>Nice!</button></div>`;
