// Shared looks: stickers, trading cards, tickets and the swipe row used across the screens.
import { goods } from './coins.js';
import { CATS } from './quests.js';
import { esc } from './util.js';

// ---------- Stickers ----------
// Place and category stickers a quest can use (each also has a map pin in icons/pins).
export const PLACE_STICKERS = {
  explore: 'Explore', nature: 'Nature', local: 'Local', mystery: 'Mystery', deed: 'Good deed', weekly: 'Weekly',
  beach: 'Beach', playground: 'Playground', skate: 'Skate park', museum: 'Museum', food: 'Food', cinema: 'Cinema',
  arcade: 'Arcade', bowling: 'Bowling', sport: 'Sport', dogs: 'Dog park', zoo: 'Zoo', bookbox: 'Street library',
  magnifier: 'Spot it', chest: 'Treasure trail', rain: 'Rain', sun: 'Sun', cloud: 'Cloud', wind: 'Wind', fog: 'Fog', snow: 'Snow', sunrise: 'Sunrise', sunset: 'Sunset', moon: 'Night',
  art: 'Art', history: 'History', view: 'View', library: 'Library',
};
// A quest can name its sticker in q.pin; otherwise its category decides.
export const placeSticker = (q) => (q.cat === 'photo' ? 'magnifier' : [q.pin, q.cat].find((n) => Object.hasOwn(PLACE_STICKERS, n)) || 'explore');
export const questSticker = (q) => (q.tier === 'weekly' ? 'weekly' : placeSticker(q));

// Names starting with "tab-" reuse a tab bar icon.
export const stickerSrc = (name) => (name.startsWith('tab-') ? `./icons/tabs/${name.slice(4)}.svg` : `./icons/stickers/${name}.svg`);
export const sticker = (name, cls = '') => `<img class="stk ${cls}" src="${stickerSrc(name)}" alt="" draggable="false">`;

// ---------- Line icons ----------
const ICONS = {
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  directions: '<path d="M20 4L4 11l7 2 2 7z" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  prev: '<path d="M15 5l-7 7 7 7"/>',
};
export const icon = (name) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

// ---------- Colours ----------
// An element with class "hue" gets its tints from --c. Quests use their category's colour, cards their rarity's.
export const catHue = (cat) => `--c:${(CATS[cat] || CATS.explore).deep}`;

// ---------- Trading card ----------
// Sizes scale with the card's width, so the same markup works from 80px to full screen.
export function tradingCard({ name, title, hue = '', style = '', tag = '', foot = '', photoKey = null, cls = '', attrs = '', el = 'button' }) {
  const art = photoKey
    ? `<div class="tc-art tc-photo" data-photo="${esc(photoKey)}"></div>${sticker(name, 'tc-corner')}`
    : `<div class="tc-art">${sticker(name)}</div>`;
  const long = title.length > 34 ? 'long' : ''; // set smaller, so the whole title fits on two lines
  return `<${el} class="tc hue ${hue} ${cls} ${long}" style="${style}" ${attrs}><div class="tc-box"><div class="tc-frame">
    <div class="tc-pic">${art}${tag ? `<span class="tc-tag">${esc(tag)}</span>` : ''}</div>
    <div class="tc-title"><span>${esc(title)}</span></div>
    ${foot ? `<div class="tc-foot">${foot}</div>` : ''}
  </div></div></${el}>`;
}

// ---------- Coins and card backs ----------
export const coinPill = (n, cls = '') => `<span class="coins ${cls}" role="img" aria-label="${n} coins">${sticker('coin')}${n}</span>`;
// The back of a face-down card: the one you wear, or the game's own.
export function cardBack(id) {
  const g = goods(id);
  return `<div class="card-back ${g ? `back-${g.id}` : ''}">${sticker(g ? g.sticker : 'explore')}</div>`;
}

// ---------- Ticket ----------
export function ticket({ name, title, sub, xp, coins = 0, cat, done = false, attrs = '' }) {
  return `<button class="tick hue ${done ? 'done' : ''}" style="${catHue(cat)}" ${attrs}><div class="tick-in">
    <div class="tick-main"><div class="tick-pic">${sticker(name)}</div><div class="tick-text"><div class="tick-title">${esc(title)}</div><div class="tick-sub">${esc(sub)}</div></div></div>
    <div class="tick-stub">${done ? '<span class="stamp">Done</span>' : `<b>${xp}</b><span>XP</span>${coins ? coinPill(coins) : ''}`}</div>
  </div></button>`;
}

// ---------- Big quest card: a wide picture with the reward on it ----------
export function questCard({ name, title, sub, xp, coins = 0, cat, done = false, attrs = '' }) {
  return `<button class="bigq hue ${done ? 'done' : ''}" style="${catHue(cat)}" ${attrs}>
    <div class="bigq-art"><span class="bigq-xp">${done ? 'Done' : `${xp} XP`}</span>${done ? '' : `<span class="bigq-odds">Better odds</span>${coins ? coinPill(coins) : ''}`}${sticker(name)}</div>
    <div class="bigq-foot"><div><b>${esc(title)}</b><span>${esc(sub)}</span></div><i>${done ? icon('check') : 'Show'}</i></div></button>`;
}

// ---------- Dare card: a quest you can do anywhere ----------
export function dareCard({ name, title, xp, coins = 0, cat, done = false, attrs = '' }) {
  return `<button class="dare hue ${done ? 'done' : ''}" style="${catHue(cat)}" ${attrs}>
    <span class="dare-art"><em>${done ? 'Done' : `${xp} XP`}</em>${coins && !done ? coinPill(coins) : ''}${sticker(name)}</span><b>${esc(title)}</b><span class="dare-go">${done ? 'See card' : 'Start'}</span></button>`;
}

// ---------- Stamp strip: one sticker for each quest, in colour once it's done ----------
export function stampStrip(label, items) {
  const done = items.filter((i) => i.done).length;
  return `<div class="stamps ${done === items.length ? 'full' : ''}"><div class="stamps-head"><b>${done === items.length ? 'All done!' : esc(label)}</b><span>${done} of ${items.length}</span></div>
    <div class="stamps-row">${items.map((i) => `<div class="${i.done ? 'got' : ''} ${i.fresh ? 'fresh' : ''}">${sticker(i.name)}${i.done ? icon('check') : ''}</div>`).join('')}</div></div>`;
}

// ---------- Swipe row ----------
// Cards snap to the centre; the ones beside it tilt away. onCenter runs when a different card reaches the middle.
export function swipeRow(row, { tilt = 4, onCenter } = {}) {
  let frame = 0;
  let current = -1;
  const middleOf = (c) => c.offsetLeft + c.offsetWidth / 2;
  const layout = () => {
    frame = 0;
    const cards = [...row.children];
    if (!cards.length || !row.clientWidth) return;
    const mid = row.scrollLeft + row.clientWidth / 2;
    const offs = cards.map((c) => (middleOf(c) - mid) / c.offsetWidth);
    let best = 0;
    offs.forEach((o, i) => { if (Math.abs(o) < Math.abs(offs[best])) best = i; });
    cards.forEach((c, i) => {
      if (Math.abs(offs[i]) > 2.5) return; // off screen
      const k = Math.max(-1, Math.min(1, offs[i]));
      c.style.transform = `translateY(${Math.abs(k) * 6}%) rotate(${k * tilt}deg) scale(${1 - Math.abs(k) * 0.16})`;
    });
    if (best !== current) {
      current = best;
      cards.forEach((c, i) => c.classList.toggle('center', i === best));
      onCenter?.(best);
    }
  };
  row.onscroll = () => { frame ||= requestAnimationFrame(layout); };
  return {
    refresh() { current = -1; layout(); },
    go(i, smooth = true) {
      const c = row.children[i];
      if (c) row.scrollTo({ left: middleOf(c) - row.clientWidth / 2, behavior: smooth ? 'smooth' : 'instant' });
    },
    get index() { return current; },
  };
}
