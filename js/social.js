// Playing with others: the party board, leagues, friends' card posts and swap offers.
// Everything shown comes from a "source" (see social-sample.js), so a server can replace the sample one without touching the screens.
import { $, $$, esc, timeLeftWeek } from './util.js';
import { CATS } from './quests.js';
import { RARITIES, rarityOf } from './progress.js';
import { sticker, stickerSrc, questSticker, icon, catHue, tradingCard } from './looks.js';

const SWIPE_PX = 90; // how far a card must be dragged to count as an answer
const SWAP_ICON = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/></svg>';
const ENTRY = {
  quests: { page: 'parties', name: 'fox', title: 'Find a party', sub: 'Do quests together for 25% more XP' },
  cards: { page: 'offers', name: 'tab-cards', title: 'Swap offers', sub: 'See what others would trade' },
  me: { page: 'league', name: 'weekly', title: 'Leagues', sub: 'This week’s ranking' },
};
const HOME = { parties: 'quests', offers: 'cards', league: 'me', friends: 'feed' };
const PARTY_TABS = [['friends', 'Friends'], ['nearby', 'Nearby'], ['invites', 'Invites']];
const NO_PARTIES = { friends: 'No friends have a party going. Start one and they’ll see it here.', nearby: 'No parties nearby right now. Start one of your own.', invites: 'No invites right now.' };

function ago(ts) {
  const min = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  if (min < 1440) return `${Math.round(min / 60)} h ago`;
  const d = Math.round(min / 1440);
  return `${d} day${d === 1 ? '' : 's'} ago`;
}
const face = (name, cls = '') => `<span class="face ${cls}">${sticker(name)}</span>`;
const segments = (attr, list, on, label) => `<div class="tabs" role="group" aria-label="${label}">${list.map(([id, text]) => `<button class="${id === on ? 'active' : ''}" aria-pressed="${id === on}" ${attr}="${id}">${text}</button>`).join('')}</div>`;
const feedTabs = (on) => segments('data-feed', [['friends', 'Friends'], ['mine', 'My journal']], on, 'Journal');
const socialCard = (c, opts = {}) => tradingCard({ name: questSticker(c), title: c.title, hue: 'r-' + c.rarity, el: 'div', ...opts });

// game: { quests(), avatar(), showScreen, showModal, toast }
export function createSocial(source, game) {
  const pages = {};
  let partyTab = 'nearby';

  function page(name) {
    if (!pages[name]) {
      const el = document.createElement('div');
      el.className = 'screen-scroll social hidden';
      el.innerHTML = `${source.sample ? '<p class="sample-note">Preview with made-up players</p>' : ''}<div></div>`;
      $(`#screen-${HOME[name]}`).append(el);
      pages[name] = el;
    }
    return pages[name];
  }
  function show(name, on) {
    const el = page(name);
    el.classList.toggle('hidden', !on);
    // What's underneath can't be reached while a page covers it.
    [...el.parentElement.children].forEach((c) => { if (c !== el) c.inert = on; });
  }
  async function open(name) {
    show(name, true);
    page(name).scrollTop = 0;
    await RENDER[name](page(name).lastElementChild);
  }
  const close = (name) => pages[name] && show(name, false);
  const back = (name) => `<button class="round-btn" data-back="${name}" aria-label="Back">${icon('prev')}</button>`;

  // ---------- Party board ----------
  function partyHTML(p) {
    const extra = p.people.length > 4 ? p.people.length - 3 : 0;
    const people = extra ? p.people.slice(0, 3) : p.people;
    const full = p.people.length >= p.size;
    const button = p.mine ? '<button class="btn small ghost" data-cancel>Cancel</button>'
      : p.joined ? '<button class="btn small ghost" data-leave>Leave</button>'
      : p.asked ? '<button class="btn small ghost" data-unask>Asked</button>'
      : full ? '<button class="btn small ghost" disabled>Full</button>'
      : partyTab === 'nearby' ? '<button class="btn small go" data-ask>Ask to join</button>'
      : `${partyTab === 'invites' ? '<button class="btn small ghost" data-decline>Not now</button>' : ''}<button class="btn small go" data-join>Join</button>`;
    return `<section class="party hue" style="${catHue(p.quest.cat)}" data-party="${esc(p.id)}">
      <div class="party-top">${sticker(questSticker(p.quest))}<div class="row-main"><h2>${esc(p.name)}</h2><div class="row-sub">${esc(p.quest.place)}, ${esc(p.starts)}</div></div></div>
      <div class="party-bottom"><div class="faces">${people.map((n) => face(n)).join('')}${extra ? `<span class="face more">+${extra}</span>` : ''}</div><span class="party-count">${p.people.length} of ${p.size}</span>${button}</div>
    </section>`;
  }

  async function renderParties(root) {
    const list = await source.parties(partyTab);
    root.innerHTML = `
      <div class="screen-head">${back('parties')}<h1>Find a party</h1><button class="btn small dark" data-start>Start one</button></div>
      ${segments('data-ptab', PARTY_TABS, partyTab, 'Which parties')}
      <div class="stack">
        ${list.map(partyHTML).join('') || `<div class="empty">${sticker('fox')}${NO_PARTIES[partyTab]}</div>`}
        <div class="safe">${sticker('done')}<span>Meet at the quest pin, in a public place.</span></div>
      </div>`;
    const again = () => renderParties(root);
    $$('[data-ptab]', root).forEach((b) => (b.onclick = () => { partyTab = b.dataset.ptab; again(); }));
    $('[data-start]', root).onclick = startParty;
    const act = (attr, status, say) => $$(`[${attr}]`, root).forEach((b) => (b.onclick = async () => {
      const p = list.find((x) => x.id === b.closest('[data-party]').dataset.party);
      await source.setParty(p.id, status);
      if (say) game.toast(say(p));
      again();
    }));
    act('data-ask', 'asked');
    act('data-unask', 'none');
    act('data-join', 'joined', (p) => `${sticker(questSticker(p.quest))}<span>You’re in <b>${esc(p.name)}</b></span>`);
    act('data-leave', 'none');
    act('data-decline', 'declined');
    act('data-cancel', 'cancelled');
  }

  function startParty() {
    const quests = game.quests().slice(0, 5);
    if (!quests.length) { game.toast('Waiting for quests near you. Try again in a moment.'); return; }
    let quest = quests[0];
    let starts = 'starts now';
    let open_ = 'friends';
    const chips = (attr, list, on) => `<div class="chips">${list.map(([id, t]) => `<button class="chip ${id === on ? 'active' : ''}" aria-pressed="${id === on}" ${attr}="${id}">${t}</button>`).join('')}</div>`;
    game.showModal(`
      <h2>Start a party</h2>
      <div class="field">Which quest?</div>
      <div class="group pick">${quests.map((q, i) => `<button class="line" data-pick="${i}" aria-pressed="${!i}">${sticker(questSticker(q))}<div class="row-main">${esc(q.title)}</div>${icon('check')}</button>`).join('')}</div>
      <div class="field">When?</div>
      ${chips('data-when', [['starts now', 'Now'], ['starts in 1 hour', 'In 1 hour'], ['tomorrow, 10 am', 'Tomorrow, 10 am']], starts)}
      <div class="field">Who can see it?</div>
      ${chips('data-who', [['friends', 'Friends'], ['nearby', 'Anyone nearby']], open_)}
      <p class="small muted">Everyone meets at the quest pin. Your own location is never shown.</p>
      <div class="modal-actions"><button class="btn primary block" data-go>Start party</button><button class="btn ghost block" data-close>Cancel</button></div>`, (root, done) => {
      const choose = (attr, set) => $$(`[${attr}]`, root).forEach((b) => (b.onclick = () => {
        set(b.getAttribute(attr));
        $$(`[${attr}]`, root).forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); });
      }));
      choose('data-pick', (i) => { quest = quests[i]; });
      choose('data-when', (v) => { starts = v; });
      choose('data-who', (v) => { open_ = v; });
      $('[data-go]', root).onclick = async () => {
        await source.startParty({ quest, starts, who: open_, avatar: game.avatar() });
        partyTab = open_;
        done();
        renderParties(page('parties'));
      };
    });
  }

  // ---------- Leagues ----------
  async function renderLeague(root) {
    const { rarity, players } = await source.league();
    const next = RARITIES[RARITIES.findIndex((r) => r.id === rarity) + 1];
    const moved = (n) => (n > 0 ? `Up ${n}` : n < 0 ? `Down ${-n}` : 'Same');
    root.innerHTML = `
      <div class="screen-head">${back('league')}<h1>Leagues</h1><span>${timeLeftWeek()} left</span></div>
      <div class="league hue r-${rarity}"><div class="league-in">${sticker('weekly')}<div><b>${rarityOf(rarity).name} league</b><p>${next ? `Top 3 move up to ${next.name} on Monday` : 'You’re in the top league'}</p></div></div></div>
      <ol class="ranks">${players.map((p, i) => `<li class="rank ${p.you ? 'you' : ''}"><div class="rank-n n${i + 1}">${i + 1}</div>${sticker(p.you ? game.avatar() : p.avatar)}<div class="row-main"><b>${p.you ? 'You' : esc(p.name)}</b><div class="row-sub">${moved(p.moved)}</div></div><span>${p.xp.toLocaleString()} XP</span></li>`).join('')}</ol>`;
  }

  // ---------- Friends' card posts ----------
  async function renderFriends(root) {
    const posts = await source.posts();
    root.innerHTML = `${feedTabs('friends')}
      <div class="stack">${posts.map((p) => `<article class="post" data-post="${esc(p.id)}">
        <div class="post-who">${face(p.avatar)}<div class="row-main"><b>${esc(p.name)}</b><div class="row-sub">${ago(p.ts)}, ${esc(p.card.place)}</div></div></div>
        <div class="post-main">${socialCard(p.card, { tag: rarityOf(p.card.rarity).name })}<div><h2>${esc(p.title)}</h2><p>${esc(p.text)}</p></div></div>
        <div class="cheers">${p.cheers.map((c) => `<button class="cheer ${c.on ? 'on' : ''}" data-cheer="${c.name}" aria-pressed="${!!c.on}" aria-label="Cheer with ${c.label}, ${c.n}">${sticker(c.name)}${c.n}</button>`).join('')}</div>
      </article>`).join('') || `<div class="empty">${sticker('tab-feed')}Nothing from friends yet.</div>`}</div>`;
    $$('[data-cheer]', root).forEach((b) => (b.onclick = async () => {
      const cheer = await source.cheer(b.closest('[data-post]').dataset.post, b.dataset.cheer);
      b.classList.toggle('on', cheer.on);
      b.setAttribute('aria-pressed', cheer.on);
      b.lastChild.textContent = cheer.n;
    }));
  }

  // ---------- Swap offers ----------
  async function renderOffers(root) {
    const offers = await source.offers();
    const head = (right) => `<div class="screen-head">${back('offers')}<h1>Swap offers</h1><span>${right}</span></div>`;
    if (!offers.length) {
      root.innerHTML = `${head('')}<div class="empty">${sticker('tab-cards')}No more offers right now.</div>`;
      return;
    }
    const [o, after] = offers;
    const foot = (c) => `<span>${esc(c.place)}</span><span>${esc(c.date)}</span>`;
    const same = o.gives.rarity === o.wants.rarity;
    root.innerHTML = `${head(`${offers.length} waiting`)}
      <div class="offer-stage hue r-${o.gives.rarity}">
        ${after ? `<div class="offer-next">${socialCard(after.gives, { foot: foot(after.gives), tag: rarityOf(after.gives.rarity).name })}</div>` : ''}
        <div class="offer-card">${socialCard(o.gives, { foot: foot(o.gives), tag: rarityOf(o.gives.rarity).name })}</div>
      </div>
      <div class="offer-ask">${face(o.avatar)}<div class="row-main"><b>${esc(o.name)} wants your ${esc(o.wants.title)}</b><div class="row-sub">${rarityOf(o.gives.rarity).name} for ${same ? '' : 'your '}${rarityOf(o.wants.rarity).name}${o.youHave > 1 ? `, and you have ${o.youHave}` : ', your only one'}</div></div>
        <span class="offer-mine hue r-${o.wants.rarity}">${sticker(questSticker(o.wants))}</span></div>
      <div class="offer-actions"><button data-no><span>${icon('close')}</span>No thanks</button><button data-yes><span>${SWAP_ICON}</span>Swap</button></div>`;

    const card = $('.offer-card', root);
    const settle = () => { card.style.transform = ''; card.style.opacity = ''; };
    let busy = false;
    const answer = async (yes) => {
      if (busy) return;
      busy = true;
      // Giving a card away can't be undone, so a swipe alone never does it.
      if (yes && !(await confirmSwap(o))) { busy = false; settle(); return; }
      card.style.transform = `translateX(${yes ? 130 : -130}%) rotate(${yes ? 18 : -18}deg)`;
      card.style.opacity = 0;
      await Promise.all([source.answerOffer(o.id, yes), new Promise((r) => setTimeout(r, 220))]);
      if (yes) game.toast(`${sticker(questSticker(o.gives))}<span>You got <b>${esc(o.gives.title)}</b></span>`);
      await renderOffers(root);
    };
    $('[data-no]', root).onclick = () => answer(false);
    $('[data-yes]', root).onclick = () => answer(true);

    let from = null;
    card.onpointerdown = (e) => { if (busy) return; from = e.clientX; card.setPointerCapture(e.pointerId); card.classList.add('drag'); };
    card.onpointermove = (e) => { if (from != null) { const x = e.clientX - from; card.style.transform = `translateX(${x}px) rotate(${x / 18}deg)`; } };
    const drop = (e) => {
      if (from == null) return;
      const x = e.type === 'pointerup' ? e.clientX - from : 0;
      from = null;
      card.classList.remove('drag');
      if (Math.abs(x) > SWIPE_PX) answer(x > 0); else settle();
    };
    card.onpointerup = card.onpointercancel = drop;
  }

  async function confirmSwap(o) {
    return (await new Promise((resolve) => {
      game.showModal(`<h2 class="center">Swap these cards?</h2>
        <div class="swap-pair"><div>${socialCard(o.wants, { tag: rarityOf(o.wants.rarity).name })}<p>You give</p></div>${SWAP_ICON}<div>${socialCard(o.gives, { tag: rarityOf(o.gives.rarity).name })}<p>You get</p></div></div>
        <div class="modal-actions"><button class="btn primary block" data-sure>Swap cards</button><button class="btn ghost block" data-close>Keep mine</button></div>`,
      (root, done) => { $('[data-sure]', root).onclick = () => { resolve(true); done(); }; }).then(() => resolve(false));
    }));
  }

  const RENDER = { parties: renderParties, league: renderLeague, friends: renderFriends, offers: renderOffers };

  // One listener covers the ways in and out, since the game redraws its own screens often.
  $('#screens').addEventListener('click', (e) => {
    const b = e.target.closest('[data-social], [data-back], [data-feed]');
    if (!b) return;
    if (b.dataset.social) open(b.dataset.social);
    else if (b.dataset.back) close(b.dataset.back);
    else if (b.dataset.feed === 'friends') open('friends'); else close('friends');
  });

  return {
    // Goes to a page from anywhere in the game.
    goTo(name) { game.showScreen(HOME[name]); open(name); },
    // The row on a game screen that leads to the page about it.
    entry(screen) {
      if (screen === 'feed') return feedTabs('mine');
      const { page: name, name: art, title, sub } = ENTRY[screen];
      return `<button class="group line tap social-entry" data-social="${name}"><img class="stk" src="${stickerSrc(art)}" alt=""><div class="row-main"><b>${title}</b><div class="row-sub">${sub}</div></div>${icon('next')}</button>`;
    },
    // Tapping a tab always starts at the top of it; the journal opens on friends.
    onScreen(screen) {
      Object.keys(pages).forEach(close);
      if (screen === 'feed') open('friends');
    },
  };
}
