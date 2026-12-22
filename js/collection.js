// The Card sets page and the Combine cards page.
import { $, $$, esc } from './util.js';
import { sticker, icon, coinPill, PLACE_STICKERS } from './looks.js';
import { RARITIES, rarityOf } from './progress.js';
import { openPage, closePage } from './page.js';
import { SETS, COMBINE_N, COMBINE_COST, setsNow, setsToClaim, setPrize, claimSet, nextRarity, canCombine, sparesOf, combine } from './sets.js';

// game: { state, save, showModal, toast, addFeed, confetti, cardHTML, hydratePhotos, onChange, onClose }
export function createCollection(game) {
  const { state } = game;

  // ---------- Two rows on the Cards screen ----------
  function entry() {
    const won = setsToClaim(state).length;
    const done = Object.keys(state.sets).length;
    const can = RARITIES.some((r) => canCombine(state, r.id));
    const row = (attr, name, title, sub, hot) => `<button class="group line tap" ${attr}>${sticker(name)}<div class="row-main"><b>${title}</b><div class="row-sub">${sub}</div></div>${hot ? `<span class="hot-dot">${hot}</span>` : ''}${icon('next')}</button>`;
    return `<div class="card-rows">${row('data-sets', 'tab-cards', 'Card sets', won ? 'A prize is ready' : `${done} of ${SETS.length} finished`, won)}${row('data-combine', 'mystery', 'Combine cards', can ? 'Turn three cards into a rarer one' : `Needs ${COMBINE_N} cards of one rarity`)}</div>`;
  }
  function bind(root) {
    $('[data-sets]', root)?.addEventListener('click', () => openSets());
    $('[data-combine]', root)?.addEventListener('click', () => openCombine());
  }

  // ---------- Sets ----------
  const prizeHTML = (p) => (p.good ? sticker(p.good.sticker, 'set-prize') : coinPill(p.coins));
  function openSets(top = true) {
    const sets = setsNow(state);
    // Ready to collect first, then the closest to finished, with collected ones last.
    const order = (s) => (s.claimed ? -1 : s.have.length);
    const list = sets.slice().sort((a, b) => order(b) - order(a));
    openPage({
      title: 'Card sets', cls: 'sets', top, closed: game.onClose, right: `<span class="page-note">${Object.keys(state.sets).length} of ${SETS.length} done</span>`,
      html: list.map((s) => {
        const prize = setPrize(state, s);
        const ready = s.full && !s.claimed;
        return `<section class="card-set hue ${s.full ? 'full' : ''}" style="--c:${s.colour}"><div class="set-head"><div><h2>${s.name}</h2><p>${s.claimed ? 'Finished!' : ready ? 'All five found!' : `${s.have.length} of ${s.pins.length} cards`}</p></div>${s.claimed ? icon('check') : prizeHTML(prize)}</div>
          <div class="set-slots">${s.pins.map((p) => `<div class="${s.have.includes(p) ? 'got' : ''}"><span>${sticker(p)}</span>${PLACE_STICKERS[p]}</div>`).join('')}</div>
          ${ready ? `<button class="btn dark block" data-claim="${s.id}">Collect ${prize.good ? `the ${prize.good.name}` : `${prize.coins} coins`}</button>` : ''}</section>`;
      }).join('') + '<p class="shop-note">Any card from a place counts, even one you’ve combined.</p>',
      bind: (root) => $$('[data-claim]', root).forEach((b) => (b.onclick = () => {
        const s = SETS.find((x) => x.id === b.dataset.claim);
        const prize = claimSet(state, s);
        if (!prize) return;
        const name = prize.good ? prize.good.name : `${prize.coins} coins`;
        game.addFeed(prize.good?.sticker || 'coin', `Finished the ${s.name} set and won ${prize.good ? `the ${name}` : name}`);
        game.save(true);
        game.onChange();
        openSets(false);
        game.showModal(`${game.confetti()}<h1 class="burst-title">${s.name}</h1>
          <div class="burst-main"><div class="loot">${sticker(prize.good?.sticker || 'coin')}</div><p class="burst-text">You finished the set and won <b>${prize.good ? `the ${name}` : name}</b>.${prize.good ? ' Find it in the shop to wear it.' : ''}</p></div>
          <div class="burst-actions"><button class="btn dark block" data-close>Nice!</button></div>`, null, { look: 'burst r-legendary' });
      })),
    });
  }

  // ---------- Combining ----------
  let rarity = null;
  let picked = []; // card ids
  let keep = null;
  function choose(r) {
    rarity = r;
    picked = sparesOf(state, r).map((c) => c.id);
    keep = picked[0];
  }
  const cardOf = (id) => state.cards.find((c) => c.id === id);
  const chips = () => `<div class="combine-kinds">${RARITIES.filter((r) => nextRarity(r.id)).map((r) => `<button class="chip hue r-${r.id} ${r.id === rarity ? 'active' : ''}" data-kind="${r.id}" aria-pressed="${r.id === rarity}" ${canCombine(state, r.id) ? '' : 'disabled'}>${r.name} <b>${state.cards.filter((c) => c.rarity === r.id).length}</b></button>`).join('')}</div>`;

  function openCombine(top = true) {
    if (!rarity || !canCombine(state, rarity)) {
      const first = RARITIES.find((r) => canCombine(state, r.id));
      if (first) choose(first.id); else rarity = null;
    } else if (picked.length !== COMBINE_N || picked.some((id) => cardOf(id)?.rarity !== rarity)) choose(rarity);
    const page = { title: 'Combine', cls: 'combine', top, closed: game.onClose, right: coinPill(state.coins, 'big') };
    const intro = '<p class="page-intro">Three cards of one rarity become one that’s a step rarer.</p>';
    if (!rarity) {
      openPage({ ...page, html: `${intro}<div class="empty">${sticker('tab-cards')}You need ${COMBINE_N} cards of the same rarity. Finish more quests, then come back.</div>` });
      return;
    }
    const mine = cardOf(keep);
    const up = nextRarity(rarity);
    const poor = state.coins < COMBINE_COST;
    openPage({
      ...page,
      html: `${intro}${chips()}
        <h2>Tap the one to keep</h2>
        <div class="combine-three">${picked.map(cardOf).map((c) => `<button class="${c.id === keep ? 'keep' : ''}" data-keep="${c.id}" aria-pressed="${c.id === keep}" aria-label="Keep ${esc(c.title)}">${game.cardHTML(c, { cls: 'mini', el: 'div' })}<em>${c.id === keep ? 'Keep' : 'Use up'}</em></button>`).join('')}</div>
        <button class="link combine-change" data-pick>Pick other cards</button>
        <div class="combine-out">${game.cardHTML({ ...mine, rarity: up }, { foot: true, tag: true, el: 'div' })}</div>
        <button class="btn primary block" data-go ${poor ? 'disabled' : ''}>Combine for ${coinPill(COMBINE_COST)}</button>
        <p class="shop-note">${poor ? `You have ${state.coins} of ${COMBINE_COST} coins.` : 'The other two cards are used up for good.'}</p>`,
      bind: (root) => {
        game.hydratePhotos(root);
        $$('[data-kind]', root).forEach((b) => (b.onclick = () => { choose(b.dataset.kind); openCombine(false); }));
        $$('[data-keep]', root).forEach((b) => (b.onclick = () => { keep = b.dataset.keep; openCombine(false); }));
        $('[data-pick]', root).onclick = () => pickCards(picked.slice());
        $('[data-go]', root).onclick = go;
      },
    });
  }

  function pickCards(now, top = true) {
    const full = now.length === COMBINE_N;
    openPage({
      title: `Pick ${COMBINE_N} cards`, cls: 'combine', top, closed: game.onClose, right: `<span class="page-note">${now.length} of ${COMBINE_N}</span>`,
      html: `<div class="combine-grid">${state.cards.filter((c) => c.rarity === rarity).map((c) => `<button class="${now.includes(c.id) ? 'keep' : ''}" data-id="${c.id}" aria-pressed="${now.includes(c.id)}" aria-label="${esc(c.title)}">${game.cardHTML(c, { cls: 'mini', el: 'div' })}${now.includes(c.id) ? icon('check') : ''}</button>`).join('')}</div>
        <div class="page-actions"><button class="btn primary block" data-use ${full ? '' : 'disabled'}>Use these three</button></div>`,
      bind: (root) => {
        game.hydratePhotos(root);
        $$('[data-id]', root).forEach((b) => (b.onclick = () => {
          const { id } = b.dataset;
          if (now.includes(id)) now = now.filter((x) => x !== id);
          else if (full) { game.toast(`That’s ${COMBINE_N} already. Tap one to take it out.`); return; } else now = [...now, id];
          pickCards(now, false);
        }));
        $('[data-use]', root).onclick = () => { picked = now; keep = picked.includes(keep) ? keep : picked[0]; openCombine(); };
      },
    });
  }

  function go() {
    const card = combine(state, picked, keep);
    if (!card) return;
    picked = [];
    game.addFeed('mystery', `Combined three cards into ${rarityOf(card.rarity).name} “${card.title}”`);
    game.save(true);
    game.onChange();
    openCombine();
    game.showModal(`${game.confetti()}<h1 class="burst-title">Now ${rarityOf(card.rarity).name}!</h1>
      <div class="burst-main">${game.cardHTML(card, { cls: 'big', foot: true, tag: true, el: 'div' })}</div>
      <div class="burst-actions"><button class="btn dark block" data-close>Nice!</button></div>`, (root) => game.hydratePhotos(root), { look: `burst r-${card.rarity}` });
  }

  return { entry, bind, close: closePage };
}
