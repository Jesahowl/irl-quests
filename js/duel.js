// Duels: compare two cards, pick a rival, put three cards on the Wild, Smart and Fun places, then flip.
import { $, $$, esc, dayKey } from './util.js';
import { rarityOf, ITEMS, rollItem } from './progress.js';
import { DUEL_COINS, WINS_TO_KEEP, GOODS, owns } from './coins.js';
import { sticker, coinPill, cardBack, questSticker, icon, tradingCard } from './looks.js';
import {
  STATS, HAND, PLACES, RIVALS, statsOf, powerOf, teamPower, winnerAt, scoreOf, rivalHand, rivalLayout, openPlace,
} from './duel-rules.js';

export const PRIZES_A_DAY = 3;
export const PRIZE_XP = 15;

// ---------- Stats on a card ----------
export const STAT_ICONS = {
  wild: '<path d="M6 18C4 9 10 5 19 5c0 9-4 15-13 13zM6 18l7-7"/>',
  smart: '<path d="M9.5 18h5M10.500 21h3M8.500 14.500a6 6 0 1 1 7 0c-.7.6-1 1.200-1 2h-5c0-.8-.3-1.400-1-2z"/>',
  fun: '<path d="M12 3.500l2.600 5.500 6 .8-4.400 4.100 1.100 6L12 17l-5.300 2.900 1.100-6L3.400 9.800l6-.8z"/>',
};
export const statIcon = (id) => `<i class="stat-ico s-${id}"><svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${STAT_ICONS[id]}</svg></i>`;
export const statStrip = (c) => {
  const stats = statsOf(c);
  return STATS.map((s) => `<span class="stat" role="img" aria-label="${s.name} ${stats[s.id]}">${statIcon(s.id)}${stats[s.id]}</span>`).join('');
};
export const powerBadge = (n) => `<b class="power" role="img" aria-label="Power ${n}">${n}</b>`;
export const statBars = (c) => {
  const stats = statsOf(c);
  return `<div class="stat-bars"><div class="stat-total"><b>Power</b>${powerBadge(powerOf(c))}</div>
    ${STATS.map((s) => `<div class="stat-bar s-${s.id}">${statIcon(s.id)}<span>${s.name}</span><i style="--p:${stats[s.id] * 10}%"></i><b>${stats[s.id]}</b></div>`).join('')}</div>`;
};

const byPower = (a, b) => powerOf(b) - powerOf(a) || b.ts - a.ts;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// game: { state, save, gainXP, earnCoins, hydratePhotos, confetti, onClose }
export function createDuels(game) {
  const { state } = game;
  const el = $('#duel');
  let duel = null; // the one being played
  let rivals = null; // today's hands, kept until your team changes or a duel is played

  const today = () => {
    if (state.duel.day !== dayKey()) Object.assign(state.duel, { day: dayKey(), prizes: 0 });
    return state.duel;
  };
  const prizesLeft = () => PRIZES_A_DAY - today().prizes;

  // Your chosen team, topped up with your strongest cards.
  function team() {
    const chosen = (state.duel.team || []).map((id) => state.cards.find((c) => c.id === id)).filter(Boolean);
    const rest = state.cards.filter((c) => !chosen.includes(c)).sort(byPower);
    return [...chosen, ...rest].slice(0, HAND);
  }

  const mini = (c, foot, el_ = 'div', attrs = '', cls = '') => tradingCard({ name: questSticker(c), title: c.title, hue: 'r-' + c.rarity, photoKey: c.photoKey, cls: `mini ${cls}`, el: el_, attrs, foot });
  const keepsake = (rival) => GOODS.find((g) => g.rival === rival.id);
  const beaten = (rival) => state.duel.beaten[rival.id] || 0;
  const statNumbers = (c) => { const s = statsOf(c); return STATS.map((x) => `<span class="n-${x.id}">${s[x.id]}</span>`).join(''); };
  const label = (c) => { const s = statsOf(c); return `${esc(c.title)}, ${rarityOf(c.rarity).name}. ${STATS.map((x) => `${x.name} ${s[x.id]}`).join(', ')}`; };
  const head = (title, attr, right = '') => `<div class="duel-head"><button class="round-btn" ${attr} aria-label="Back">${icon('prev')}</button><h1 tabindex="-1">${title}</h1>${right}</div>`;

  function draw(look, html, { top = true } = {}) {
    el.className = `overlay duel ${look}`;
    el.innerHTML = `<div class="duel-page">${html}</div>`;
    if (top) { el.scrollTop = 0; $('h1', el)?.focus({ preventScroll: true }); }
    game.hydratePhotos(el);
  }
  const on = (sel, fn) => $$(sel, el).forEach((b) => (b.onclick = () => fn(b)));

  function open() { $('#app').inert = true; home(); }
  function close() {
    el.classList.add('hidden');
    el.innerHTML = '';
    $('#app').inert = false;
    duel = null;
    game.onClose();
  }

  // ---------- Pick a rival ----------
  function home() {
    duel = null;
    const mine = team();
    const enough = mine.length >= PLACES;
    if (enough && !rivals) rivals = RIVALS.map((r) => ({ ...r, hand: rivalHand(r, teamPower(mine), mine.length) }));
    const left = prizesLeft();
    draw('', `
      ${head('Duels', 'data-close', enough ? `<span>${left ? `${plural(left, 'prize')} left today` : 'No prizes left today'}</span>` : '')}
      ${enough ? `
        ${chestHTML(left)}
        <section class="group pad">
          <div class="duel-team-head"><b>Your team, power ${teamPower(mine)}</b>${state.cards.length > HAND ? '<button class="link" data-team>Change</button>' : ''}</div>
          <div class="duel-five">${mine.map((c) => `<div class="with-power" role="img" aria-label="${label(c)}">${mini(c)}${powerBadge(powerOf(c))}</div>`).join('')}</div>
        </section>
        <h2>Pick a rival</h2>
        <div class="rivals">${rivals.map((r, i) => `<button class="hue" style="--c:${r.colour}" data-rival="${i}" aria-label="Duel ${r.name}, ${r.level}, power ${teamPower(r.hand)}"><span class="rival-pic">${sticker(r.sticker)}<em>${r.level}</em></span><b>${r.name}</b>Power ${teamPower(r.hand)}${coinPill(DUEL_COINS[r.id])}<span class="rival-go">Duel</span></button>`).join('')}</div>
        <h2>Beat them ${WINS_TO_KEEP} times to keep these</h2>
        <div class="keeps">${RIVALS.map((r) => { const g = keepsake(r); const mine_ = owns(state, g.id); return `<div class="${mine_ ? '' : 'not-yet'}">${g.kind === 'back' ? cardBack(g.id) : sticker(g.sticker)}<b>${g.name}</b>${mine_ ? 'Yours' : `${Math.min(beaten(r), WINS_TO_KEEP)} of ${WINS_TO_KEEP}`}</div>`; }).join('')}</div>
        <h2>How it works</h2>
        <div class="group pad duel-how">
          <p>Put one card on each place:</p>
          <p class="three">${STATS.map((s) => `<span>${statIcon(s.id)}${s.name}</span>`).join(' ')}</p>
          <p>The higher number wins the place. If they match, the less rare card wins it.</p>
          <p>Win more places than your rival to win coins and ${PRIZE_XP} XP, up to ${PRIZES_A_DAY} times a day. The third win opens the daily chest. You never lose a card.</p>
        </div>`
      : `<section class="group no-team">
          <div class="no-team-cards">${Array.from({ length: PLACES }, (_, i) => (mine[i] ? `<div class="have">${mini(mine[i])}</div>` : `<div>${i + 1}</div>`)).join('')}</div>
          <h2>${plural(PLACES - mine.length, 'more card')} to duel</h2><p>Finish ${plural(PLACES - mine.length, 'quest')} to fill your team.</p><button class="btn primary" data-find>Find a quest</button>
        </section>
        <h2>Waiting for you</h2>
        <div class="rivals">${RIVALS.map((r) => `<div class="hue" style="--c:${r.colour}"><span class="rival-pic">${sticker(r.sticker)}<em>${r.level}</em></span><b>${r.name}</b></div>`).join('')}</div>`}`);
    on('[data-find]', () => { close(); game.findQuest(); });
    on('[data-close]', close);
    on('[data-team]', () => editTeam());
    on('[data-rival]', (b) => start(rivals[b.dataset.rival]));
  }

  // Opens with the last prize of the day.
  function chestHTML(left) {
    const won = PRIZES_A_DAY - left;
    return `<div class="chest"><div><b>Duel chest</b><p>${left ? `${plural(left, won ? 'more win' : 'win')} ${left === 1 ? 'opens' : 'open'} it` : 'Opened. A new one comes tomorrow.'}</p>
      <div class="chest-bar">${Array.from({ length: PRIZES_A_DAY }, (_, i) => `<i class="${i < won ? 'on' : ''}"></i>`).join('')}</div></div>${sticker(left ? 'chest' : 'chest-open')}</div>`;
  }

  // ---------- Change your team ----------
  function editTeam(picked = team().map((c) => c.id), top = true) {
    const full = picked.length === HAND;
    const power = teamPower(picked.map((id) => state.cards.find((c) => c.id === id)));
    const scroll = el.scrollTop;
    draw('', `
      ${head('Your team', 'data-back', `<span>Power ${power}</span>`)}
      <p class="duel-note">${full ? 'Tap a card to take it out.' : `Pick ${plural(HAND - picked.length, 'more card')}.`}</p>
      <div class="duel-pick">${state.cards.slice().sort(byPower).map((c) => {
        const inTeam = picked.includes(c.id);
        return mini(c, statNumbers(c), 'button', `data-id="${c.id}" aria-pressed="${inTeam}" aria-label="${label(c)}" ${!inTeam && full ? 'disabled' : ''}`, inTeam ? 'picked' : '');
      }).join('')}</div>
      <div class="duel-actions"><button class="btn dark block" data-save ${full ? '' : 'disabled'}>Use this team</button></div>`, { top });
    if (!top) el.scrollTop = scroll;
    on('[data-back]', home);
    on('[data-id]', (b) => {
      const { id } = b.dataset;
      editTeam(picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id], false);
      $(`[data-id="${id}"]`, el)?.focus({ preventScroll: true });
    });
    on('[data-save]', () => { state.duel.team = picked; rivals = null; game.save(true); home(); });
  }

  // ---------- Playing ----------
  function start(rival) {
    const theirs = rivalLayout(rival, rival.hand);
    duel = { rival, hand: team(), theirs, mine: {}, held: null, shown: [openPlace()], flipping: false, flipped: null };
    play(true);
  }
  const placeOf = (c) => STATS.find((s) => duel.mine[s.id] === c)?.id;

  function play(top = false) {
    const { rival, hand, theirs, mine, held, shown, flipping, flipped } = duel;
    const ready = STATS.every((s) => mine[s.id]);
    const done = flipping && shown.length === PLACES;
    const next = STATS.find((s) => !shown.includes(s.id));
    const decided = flipping ? shown : [];
    const score = scoreOf(mine, theirs, decided);
    const lanes = STATS.map((s) => {
      const open_ = shown.includes(s.id);
      const me = mine[s.id];
      const result = flipping && open_ ? winnerAt(s.id, me, theirs[s.id]) : null;
      const number = (c) => `<b class="lane-number">${statsOf(c)[s.id]}</b>`;
      const slot = me
        ? mini(me, number(me), flipping ? 'div' : 'button', flipping ? '' : `data-place="${s.id}" aria-label="${s.name} place: ${label(me)}"`, result < 0 ? 'lost' : '')
        : `<button class="duel-slot" data-place="${s.id}" aria-label="${s.name} place, empty${held ? `. Put ${esc(held.title)} here for ${statsOf(held)[s.id]}` : ''}">${held ? `<b>${statsOf(held)[s.id]}</b><span>Put here</span>` : icon('plus')}</button>`;
      return `<div class="lane s-${s.id} ${result > 0 ? 'won' : ''} ${result === null ? '' : 'over'}">
        <div class="lane-card ${flipped === s.id ? 'flip-in' : ''}">${open_ ? mini(theirs[s.id], number(theirs[s.id]), 'div', '', result > 0 ? 'lost' : '') : cardBack(state.wear.back)}</div>
        <div class="lane-name">${statIcon(s.id)}${s.name}</div>
        <div class="lane-card">${slot}</div>
        <div class="lane-result" ${flipped === s.id ? 'aria-live="polite"' : ''}>${result === null ? '' : result > 0 ? 'You win' : result < 0 ? 'You lose' : 'Tied'}</div>
      </div>`;
    }).join('');
    // While flipping, the hand makes way for what just happened.
    const last = flipping ? STATS.find((s) => s.id === (flipped || shown[0])) : null;
    let call = '';
    if (last) {
      const [me, them] = [statsOf(mine[last.id])[last.id], statsOf(theirs[last.id])[last.id]];
      const win = winnerAt(last.id, mine[last.id], theirs[last.id]);
      const why = me !== them ? `${me} against ${them}` : win ? `Both have ${me}, so the less rare card wins` : `Both have ${me}`;
      call = `<p class="duel-call"><b>${win > 0 ? `You win ${last.name}!` : win < 0 ? `You lose ${last.name}` : `${last.name} is tied`}</b><span>${why}</span></p>`;
    }
    const hint = flipping ? '' : ready ? 'Ready? Tap a place to change it.' : held ? 'Now tap a place.' : 'Tap a card, then a place.';
    draw('table', `
      <div class="duel-bar">${flipping ? '' : `<button class="round-btn" data-quit aria-label="Leave this duel">${icon('close')}</button>`}${sticker(rival.sticker)}
        <div class="row-main"><h1 tabindex="-1">${rival.name}</h1><div class="row-sub">Most places wins</div></div>
        <div class="duel-score" role="img" aria-label="You ${score.you}, ${rival.name} ${score.rival}"><b>${score.you}</b><b>${score.rival}</b></div></div>
      <div class="lanes">${lanes}</div>
      ${flipping ? call : `<p class="duel-hint">${hint}</p>
        <div class="duel-five hand">${hand.map((c, i) => {
          const at = placeOf(c);
          return mini(c, statNumbers(c), 'button', `data-hand="${i}" aria-pressed="${held === c}" aria-label="${label(c)}${at ? ', placed' : ''}" ${at ? 'disabled' : ''}`, held === c ? 'picked' : at ? 'used' : '');
        }).join('')}</div>`}
      <div class="duel-actions"><button class="btn dark block" data-next ${ready ? '' : 'disabled'}>${done ? 'See the result' : !flipping ? 'Flip the cards' : shown.length === PLACES - 1 ? 'Flip the last card' : `Flip ${next.name}`}</button></div>`, { top });
    on('[data-quit]', home);
    on('[data-hand]', (b) => {
      const c = hand[b.dataset.hand];
      duel.held = held === c ? null : c;
      play();
      $(`[data-hand="${b.dataset.hand}"]`, el)?.focus({ preventScroll: true });
    });
    on('[data-place]', (b) => {
      const { place } = b.dataset;
      if (held) { mine[place] = held; duel.held = null; } // whatever was there goes back to your hand
      else if (mine[place]) { duel.held = mine[place]; delete mine[place]; }
      play();
      $(`[data-place="${place}"]`, el)?.focus({ preventScroll: true });
    });
    on('[data-next]', () => {
      if (done) { result(); return; }
      if (!flipping) { duel.flipping = true; duel.held = null; } else { shown.push(next.id); duel.flipped = next.id; }
      play();
      $('[data-next]', el).focus({ preventScroll: true });
    });
  }

  // Counts the duel. Returns the score and what it won.
  function settle() {
    const score = scoreOf(duel.mine, duel.theirs);
    let prize = 0;
    let coins = 0;
    let found = null; // the item in the daily chest
    let kept = null; // the rival's prize, once you've beaten them enough
    rivals = null;
    state.duel.played++;
    if (score.you > score.rival) {
      state.duel.wins++;
      if (prizesLeft() > 0) {
        prize = PRIZE_XP;
        coins = DUEL_COINS[duel.rival.id];
        game.earnCoins(coins);
        today().prizes++;
        if (!prizesLeft()) { found = ITEMS[addItem(rollItem())]; }
      }
      state.duel.beaten[duel.rival.id] = beaten(duel.rival) + 1;
      const g = keepsake(duel.rival);
      if (beaten(duel.rival) >= WINS_TO_KEEP && !owns(state, g.id)) { state.owned.push(g.id); kept = g; }
    }
    game.save(true);
    return { score, prize, coins, found, kept };
  }
  function addItem(id) { state.items[id] = (state.items[id] || 0) + 1; return id; }

  // ---------- Result ----------
  function result() {
    const { rival, mine, theirs } = duel;
    const { score, prize, coins, found, kept } = settle();
    const won = score.you > score.rival;
    const lost = score.you < score.rival;
    // The place that tells the story: the closest one the winner took.
    const side = won ? 1 : -1;
    const gap = (s) => Math.abs(statsOf(mine[s.id])[s.id] - statsOf(theirs[s.id])[s.id]);
    const key = won || lost ? STATS.filter((s) => winnerAt(s.id, mine[s.id], theirs[s.id]) === side).sort((a, b) => gap(a) - gap(b))[0] : null;
    let hero = `<div class="burst-sticker">${sticker(rival.sticker)}</div>`;
    let story = 'Nobody took more places. Try a rematch.';
    let tied = false;
    if (key) {
      const [a, b] = won ? [mine[key.id], theirs[key.id]] : [theirs[key.id], mine[key.id]];
      const [x, y] = [statsOf(a)[key.id], statsOf(b)[key.id]];
      tied = x === y;
      if (lost) {
        // Who beat you, and the two cards that decided it: yours first.
        hero = `<div class="rival-wins">${sticker(rival.sticker)}${sticker('star')}${sticker('star')}</div>
          <div class="decider">${mini(b, `<b class="lane-number">${y}</b>`, 'div')}<span>${statIcon(key.id)}${key.name}</span>${mini(a, `<b class="lane-number">${x}</b>`, 'div')}</div>`;
      } else hero = tradingCard({ name: questSticker(a), title: a.title, hue: 'r-' + a.rarity, photoKey: a.photoKey, cls: 'big', el: 'div', tag: rarityOf(a.rarity).name, foot: statStrip(a) });
      story = tied ? `Both had ${key.name} ${x}, and the less rare card wins a match.` : `${esc(a.title)} had ${key.name} ${x} against ${y}.`;
    }
    const n = prizesLeft();
    // A chest or a keepsake takes the stage, with everything you won in tiles below it.
    const big = found || kept;
    const win = (colour, art, title, sub) => `<div class="hue" style="--c:${colour}"><span>${art}</span><b>${title}</b>${sub}</div>`;
    const loot = big ? `<div class="loot">${kept && !found ? (kept.kind === 'back' ? cardBack(kept.id) : sticker(kept.sticker)) : sticker('chest-open')}<div class="loot-row">
      ${coins ? win('#b36b00', sticker('coin'), `+${coins}`, 'Coins') + win('#4335d6', sticker('star'), `+${prize}`, 'XP') : ''}
      ${found ? win('#1c7a3e', sticker(found.sticker), found.name, 'From the chest') : ''}
      ${kept ? win(kept.colour, kept.kind === 'back' ? cardBack(kept.id) : sticker(kept.sticker), kept.name, 'Yours to keep') : ''}</div></div>` : '';
    const note = found ? `${PRIZES_A_DAY} wins today, so the chest opened. A new one is ready tomorrow.`
      : kept ? `You’ve beaten ${rival.name} ${WINS_TO_KEEP} times. Find it in the shop.`
        : won && !prize ? 'You’ve had today’s prizes. Come back tomorrow for more.' : n ? `${plural(n, 'prize')} left today` : 'No prizes left today';
    draw(`result ${won ? 'won' : ''}`, `${won ? game.confetti() : ''}
      <h1 tabindex="-1">${won ? 'You win!' : lost ? `${rival.name} wins!` : 'It’s a draw'}</h1>
      <p class="burst-text">${won ? `You beat ${rival.name} ${score.you} to ${score.rival}` : lost ? `They took ${plural(score.rival, 'place')}, you took ${score.you || 'none'}` : `${score.you} each with ${rival.name}`}</p>
      <div class="burst-main">${loot || `${hero}${lost && !tied ? '' : `<p class="burst-text">${story}</p>`}`}</div>
      ${loot ? '' : `<div class="pills">${prize ? `<span class="pill">${sticker('coin')}+${coins}</span><span class="pill">${sticker('star')}+${prize} XP</span>` : `<span class="pill">${sticker('tab-cards')}Cards kept</span>`}</div>`}
      <p class="duel-note">${note}</p>
      <div class="burst-actions"><button class="btn dark block" data-again>Duel again</button><button class="btn block" data-close>Done</button></div>`);
    // The XP lands a moment later, or as you leave, so a level-up doesn't cover the win.
    let paid = !prize;
    const pay = () => { if (!paid) { paid = true; game.gainXP(prize); game.save(true); } };
    setTimeout(pay, 1800);
    on('[data-again]', () => { pay(); home(); });
    on('[data-close]', () => { pay(); close(); });
  }

  // ---------- Compare two cards ----------
  function compare(a, b = state.cards.filter((c) => c !== a).sort(byPower)[0], top = true) {
    $('#app').inert = true;
    const [x, y] = [statsOf(a), statsOf(b)];
    const [px, py] = [powerOf(a), powerOf(b)];
    const names = (list) => list.map((s) => s.name).join(' and ');
    const aWins = STATS.filter((s) => x[s.id] > y[s.id]);
    const bWins = STATS.filter((s) => y[s.id] > x[s.id]);
    const [best, other, otherWins] = px >= py ? [a, b, bWins] : [b, a, aWins];
    const same = a.title === b.title;
    const verdict = px === py ? 'These two have the same power.'
      : `${same ? `The ${rarityOf(best.rarity).name} one` : esc(best.title)} is stronger overall${otherWins.length ? `, but ${same ? 'the other' : esc(other.title)} is better at ${names(otherWins)}` : ''}.`;
    const cell = (v, wins) => `<b class="${wins ? 'better' : ''}">${v}</b>`;
    const strip = $('.duel-swap', el)?.scrollLeft || 0;
    draw('compare', `
      ${head('Which is better?', 'data-close')}
      <div class="versus">${[a, b].map((c) => tradingCard({ name: questSticker(c), title: c.title, hue: 'r-' + c.rarity, photoKey: c.photoKey, el: 'div', tag: rarityOf(c.rarity).name })).join('')}</div>
      <div class="group versus-table">
        ${STATS.map((s) => `<div class="s-${s.id}">${cell(x[s.id], x[s.id] > y[s.id])}<span>${statIcon(s.id)}${s.name}</span>${cell(y[s.id], y[s.id] > x[s.id])}</div>`).join('')}
        <div class="total">${cell(px, px > py)}<span>Power</span>${cell(py, py > px)}</div>
      </div>
      <p class="verdict" aria-live="polite">${verdict}</p>
      ${state.cards.length > 2 ? `<h2>Compare with</h2><div class="duel-swap">${state.cards.filter((c) => c !== a).sort(byPower).map((c) => mini(c, statNumbers(c), 'button', `data-id="${c.id}" aria-pressed="${c === b}" aria-label="${label(c)}"`, c === b ? 'picked' : '')).join('')}</div>` : ''}`, { top });
    if (!top && $('.duel-swap', el)) $('.duel-swap', el).scrollLeft = strip;
    on('[data-close]', close);
    on('[data-id]', (btn) => {
      compare(a, state.cards.find((c) => c.id === btn.dataset.id), false);
      $(`[data-id="${btn.dataset.id}"]`, el)?.focus({ preventScroll: true });
    });
  }

  const entry = () => {
    const left = prizesLeft();
    return `<button class="group line tap duel-entry" data-duel>${sticker('owl')}<div class="row-main"><b>Duels</b><div class="row-sub">${state.cards.length < PLACES ? `Collect ${PLACES} cards to start` : left ? `Win XP, ${plural(left, 'prize')} left today` : 'Play for fun, prizes are back tomorrow'}</div></div>${icon('next')}</button>`;
  };
  return { open, compare, entry };
}
