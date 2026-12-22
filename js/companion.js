// Companions grow as you walk with them. Each one keeps its own distance.
import { sticker } from './looks.js';
import { AVATARS, DROP_EVERY_M } from './progress.js';
import { GOODS } from './coins.js';
import { openPage } from './page.js';
import { fmtDist } from './util.js';

// hat: worn when you haven't put on another. every: metres between extra items.
export const STAGES = [
  { id: 'cub', name: 'Cub', at: 0, hat: null, every: 0, power: 'Growing up', about: 'Walk together to unlock its first power.' },
  { id: 'explorer', name: 'Explorer', at: 15000, hat: 'cowboy', every: 3000, power: 'Explorer power', about: 'Finds an extra item' },
  { id: 'champion', name: 'Champion', at: 40000, hat: 'goldcrown', every: 2000, power: 'Champion power', about: 'Finds an extra item' },
];
const round = (m) => fmtDist(m).replace('.0 ', ' ');
const aboutOf = (s) => (s.every ? `${s.about} every ${round(s.every)}.` : s.about);

export const palId = (state) => AVATARS[state.player?.avatar] || state.player?.avatar || 'explore';
const NAMES = { explore: 'Compass' };
export const palName = (id) => NAMES[id] || GOODS.find((g) => g.id === id)?.name || id[0].toUpperCase() + id.slice(1);
export const palWalked = (state) => state.pal.walked[palId(state)] || 0;
export const stageOf = (metres) => STAGES.findLast((s) => metres >= s.at);

// Walks from before companions grew count for the one you have now. Runs once.
export function startPal(state) {
  state.pal ??= { walked: { [palId(state)]: state.walk.totalM }, sinceItemM: 0 };
}
// Adds a walk. Returns the new stage if it just grew, and how many extra items it found.
export function walkPal(state, metres) {
  const id = palId(state);
  const before = stageOf(palWalked(state));
  state.pal.walked[id] = palWalked(state) + metres;
  const stage = stageOf(palWalked(state));
  let items = 0;
  if (stage.every) {
    state.pal.sinceItemM += metres;
    while (state.pal.sinceItemM >= stage.every) { state.pal.sinceItemM -= stage.every; items++; }
  }
  return { grew: stage !== before ? stage : null, items };
}

const portrait = (id, hat, cls = '') => `<div class="pal-pic ${cls}">${sticker(id)}${hat ? sticker(hat, 'head') : ''}</div>`;
const progress = (state) => {
  const m = palWalked(state);
  const stage = stageOf(m);
  const next = STAGES[STAGES.indexOf(stage) + 1];
  return { m, stage, next, p: next ? (m / next.at) * 100 : 100 };
};
const picture = (state, id) => GOODS.find((g) => g.id === id)?.sticker || id;

// The row on Me.
export function palRow(state) {
  const id = palId(state);
  const { stage, m, next, p } = progress(state);
  return `<button class="group line tap pal-row" data-pal>${sticker(picture(state, id))}<div class="row-main"><b>${palName(id)}, ${stage.name.toLowerCase()}</b><div class="pal-bar"><i style="width:${p}%"></i></div><div class="row-sub">${next ? `${fmtDist(next.at - m)} to ${next.name.toLowerCase()}` : 'Fully grown'}</div></div></button>`;
}

export function openPal(state, { hat, closed }) {
  const id = palId(state);
  const pic = picture(state, id);
  const { stage, m, next, p } = progress(state);
  openPage({
    title: `Your ${palName(id).toLowerCase()}`, cls: 'pal hue', closed,
    html: `<div class="pal-stage"><em>${stage.name}</em>${sticker('nature', 'left')}${sticker('view', 'right')}${portrait(pic, hat, stage.id)}</div>
      <div class="pal-stages">${STAGES.map((s) => `<div class="${s === stage ? 'now' : m < s.at ? 'later' : ''}"><span>${portrait(pic, s.hat, s.id)}</span><b>${s.name}</b>${s.at ? fmtDist(s.at) : 'Day one'}</div>`).join('')}</div>
      <section class="pal-box"><div class="pal-far"><b>${next ? 'Walk to grow' : 'Fully grown'}</b><span>${next ? `${fmtDist(m)} of ${fmtDist(next.at)}` : fmtDist(m)}</span></div><div class="pal-bar"><i style="width:${p}%"></i></div></section>
      <section class="pal-box pal-power">${sticker(stage.every ? 'clover' : 'shoe')}<div><b>${stage.power}</b>${aboutOf(stage)}</div></section>
      <p class="shop-note">Each companion grows on its own. You still find an item every ${fmtDist(DROP_EVERY_M)} yourself.</p>`,
  });
}

export const grewHTML = (state, stage) => `<h1 class="burst-title">${stage.name}!</h1>
  <div class="burst-main">${portrait(picture(state, palId(state)), stage.hat, 'grown')}<p class="burst-text">Your ${palName(palId(state)).toLowerCase()} grew up. ${aboutOf(stage)}</p></div>
  <div class="burst-actions"><button class="btn dark block" data-close>Nice!</button></div>`;
