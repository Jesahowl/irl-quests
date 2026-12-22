// The shop: spend coins on hats, companions, card backs and things for your walks.
import { $, $$, esc } from './util.js';
import { sticker, icon, coinPill, cardBack } from './looks.js';
import { GOODS, MAX_SAVERS, goods, isUsedUp, owns, isWorn, wear, canBuy, buy } from './coins.js';

// game: { state, save, showModal, toast, addFeed, avatar, onChange, onClose }
export function createShop(game) {
  const { state } = game;
  const el = $('#shop');
  const picture = (g) => (g.kind === 'back' ? cardBack(g.id) : sticker(g.sticker));
  const have = (g) => owns(state, g.id);
  const status = (g) => {
    if (g.kind === 'saver' && state.savers) return `${state.savers} of ${MAX_SAVERS}`;
    return isWorn(state, g) ? (g.kind === 'companion' ? 'With you' : 'On') : have(g) ? 'Yours' : '';
  };
  const tile = (g) => {
    const s = status(g);
    return `<button class="good hue ${isWorn(state, g) ? 'on' : ''}" style="--c:${g.colour}" data-good="${g.id}"><span class="good-art">${picture(g)}${s && !have(g) ? `<em>${s}</em>` : ''}</span><b>${esc(g.name)}</b>${have(g) ? `<i>${s}</i>` : coinPill(g.price)}</button>`;
  };
  const section = (title, list) => (list.length ? `<h2>${title}</h2><div class="goods">${list.map(tile).join('')}</div>` : '');

  function draw() {
    const forSale = GOODS.filter((g) => g.price || have(g));
    const of = (...kinds) => forSale.filter((g) => kinds.includes(g.kind));
    const star = of('companion').find((g) => !have(g));
    const scroll = el.scrollTop;
    el.innerHTML = `<div class="shop-page">
      <div class="shop-head"><button class="round-btn" data-close aria-label="Close the shop">${icon('close')}</button><h1 tabindex="-1">Shop</h1>${coinPill(state.coins, 'big')}</div>
      ${star ? `<button class="shop-star" data-good="${star.id}"><b>${esc(star.name)}</b><span>${esc(star.desc)}</span>${coinPill(star.price)}${sticker(star.sticker, 'star-pic')}</button>` : ''}
      ${section('Hats', of('hat'))}
      ${section('Card backs', of('back'))}
      ${section('For your walks', of('saver', 'trail', 'potion'))}
      ${section(star ? 'More companions' : 'Companions', of('companion').filter((g) => g !== star))}
      <p class="shop-note">You earn coins from quests, streaks and duels. They can’t be bought.</p></div>`;
    el.scrollTop = scroll;
    $('[data-close]', el).onclick = close;
    $$('[data-good]', el).forEach((b) => (b.onclick = () => show(b.dataset.good)));
  }

  function changed() {
    game.save(true);
    game.onChange();
    if (!el.classList.contains('hidden')) draw();
  }

  // One thing up close, to buy or to wear.
  function show(id) {
    const g = goods(id);
    const full = g.kind === 'saver' && state.savers >= MAX_SAVERS;
    const on = isWorn(state, g);
    const hero = g.kind === 'hat' ? `<div class="try-on">${sticker(game.avatar())}${sticker(g.sticker, 'head')}</div>` : picture(g);
    const verb = { companion: ['Bring along', ''], back: ['Use it', 'Stop using it'], trail: ['Turn on', 'Turn off'], hat: ['Wear it', 'Take it off'] }[g.kind];
    const main = have(g)
      ? (on && !verb[1] ? '' : `<button class="btn primary block" data-wear>${verb[on ? 1 : 0]}</button>`)
      : full ? `<p class="muted small">You have ${MAX_SAVERS}, the most you can carry.</p>`
        : canBuy(state, g) ? `<button class="btn primary block buy" data-buy>Buy for ${coinPill(g.price)}</button>`
          : `<div class="medal-bar" style="--p:${(state.coins / g.price) * 100}%"></div><p class="muted small">You have ${state.coins} of ${g.price} coins. Finish quests to earn more.</p>`;
    game.showModal(`<div class="center good-view hue" style="--c:${g.colour}"><div class="good-hero">${hero}</div><h2>${esc(g.name)}</h2><p class="muted">${esc(g.desc)}</p>
      <div class="modal-actions">${main}<button class="btn ghost block" data-close>Close</button></div></div>`, (root, closeIt) => {
      $('[data-wear]', root)?.addEventListener('click', () => { wear(state, g); closeIt(); changed(); });
      $('[data-buy]', root)?.addEventListener('click', () => {
        if (!buy(state, g)) return;
        game.addFeed(g.sticker, `Bought ${g.name} for ${g.price} coins`);
        closeIt();
        game.toast(`${sticker(g.sticker)}<span><b>${esc(g.name)}</b> ${isUsedUp(g) ? 'added' : 'is yours'}</span>`);
        changed();
      });
    });
  }

  function open() {
    $('#app').inert = true;
    el.classList.remove('hidden');
    el.scrollTop = 0;
    draw();
    $('h1', el).focus({ preventScroll: true });
  }
  function close() {
    el.classList.add('hidden');
    el.innerHTML = '';
    $('#app').inert = false;
    game.onClose();
  }
  return { open, show };
}
