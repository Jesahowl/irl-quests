import { loadState, saveState, resetState, getPhotoURL } from './store.js';
import { $, $$, esc, haversine, fmtDist, useMiles, dayKey, uid, timeLeftToday, timeLeftWeek } from './util.js';
import { CATS, THEMES, COMPLETE_RADIUS_M, ensureQuests, allQuests, findQuest, themesForDay, themesForWeek, questType, revealNearby, updateOldQuests } from './quests.js';
import {
  levelInfo, SKILLS, SKILL_MAX, skillPointsFree, GEAR, AVATARS, ITEMS, rollItem, DROP_EVERY_M,
  questXP, walkXPPerKm, RARITIES, rollRarity, rarityOf, ACHIEVEMENTS, streak, foundCards,
} from './progress.js';
import { sticker, stickerSrc, coinPill, questSticker, placeSticker, icon, catHue, tradingCard, ticket, questCard, dareCard, stampStrip, swipeRow } from './looks.js';
import { questCoins, streakCoins, startCoins, useSavers, goods, owns, GOODS, MAX_SAVERS } from './coins.js';
import { fetchWeather, weatherIsOld, skyNow, openSkyQuests, isDark, mapWeather } from './sky.js';
import { STOPS, HINT_COST, STOP_PRIZE, CHEST_PRIZE, trailStatus, startTrail, swapStop, goal, searchArea, direction } from './trail.js';
import { createCollection } from './collection.js';
import { setsToClaim } from './sets.js';
import { startPal, walkPal, palRow, openPal, grewHTML, palWalked, stageOf } from './companion.js';
import { chestNow, openChest, CHEST_COINS } from './daily-chest.js';
import { playPairs, FIRST_TRY_COINS } from './pairs.js';
import { captureMs, captureNow, countCaptures, pairsWon, clockLeft } from './capture.js';
import { startEggs, walkEggs, eggRow, openEggs, hatch, hatchedHTML } from './eggs.js';
import { walkWeek, weekGoalHTML, GOAL_M, GOAL_COINS } from './week-goal.js';
import { planWalks, startRoute, routeNow, ROUTE_COINS } from './route.js';
import { openShare, shareIcon } from './share.js';
import { createShop } from './shop.js';
import { createDuels, statStrip, statBars } from './duel.js';
import * as MapView from './map.js';

const APP_BUILD = '2026-12-22.19'; // shown in Me › Settings so we can tell which version is running
const DEFAULT_POS = { lat: -34.9285, lng: 138.6007, acc: 20 }; // Adelaide, for test mode
const state = loadState();
useMiles(state.settings.miles);
updateOldQuests(state);
startCoins(state);
if (state.player) startPal(state);
startEggs(state);
let pos = null; // current position {lat,lng,acc,ts}
let lastWalkPos = null;
let lastRevealPos = null;
let lastDrawPos = null;
let walkXPCarry = 0;
let mapReady = false;
let questTab = 'daily';
let rarityFilter = null; // a rarity id, or null for all
let cardsView = 'showcase'; // or 'all'
let journalDay = null; // 'YYYY-MM-DD' picked in the calendar
let journalMonth = null; // first day of the month shown
let screen = 'map';
let selectedQuestId = null;
let social = null; // the screens for playing with others, off unless the preview is on (see startSocial)

// =============== Helpers ===============
const save = (now) => saveState(state, now);

// One message at a time, and never over a full-screen moment such as a level-up.
const toastQueue = [];
let toastShowing = false;
function toast(msg, ms = 2200) {
  toastQueue.push([msg, ms]);
  setTimeout(nextToast, 50); // lets a dialog queued in the same moment open first
}
function nextToast() {
  if (toastShowing || !toastQueue.length || $('.modal.burst:not(.hidden)')) return;
  toastShowing = true;
  const [msg, ms] = toastQueue.shift();
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = msg;
  $('#toasts').append(t);
  setTimeout(() => { t.remove(); toastShowing = false; nextToast(); }, toastQueue.length ? Math.min(ms, 1600) : ms);
}

// Dialogs queue up, so a level-up waits for the card reveal before it. look: '' (panel), 'pop' (quest card) or 'burst' (full screen).
let modalChain = Promise.resolve();
function showModal(html, bind, { look = '', style = '' } = {}) {
  modalChain = modalChain.then(() => new Promise((resolve) => {
    const m = $('#modal');
    const body = $('#modal-body');
    m.className = `overlay modal ${look}`;
    m.style.cssText = style;
    body.innerHTML = html;
    body.scrollTop = 0;
    const close = (val) => { m.classList.add('hidden'); body.innerHTML = ''; resolve(val); setTimeout(nextToast, 300); };
    m.onclick = (e) => { if (e.target === m && look !== 'burst') close(); };
    $$('[data-close]', m).forEach((b) => (b.onclick = () => close()));
    if (bind) bind(body, close);
  }));
  return modalChain;
}

// name: the sticker shown beside the entry in the journal.
function addFeed(name, text, extra = {}) {
  state.feed.unshift({ id: uid(), ts: Date.now(), icon: name, text, ...extra });
  if (state.feed.length > 300) state.feed.length = 300;
}
// Entries saved by older versions hold an emoji instead of a sticker name.
const OLD_FEED_ICONS = {
  '⬆️': 'star', '🧪': 'potion', '🍀': 'clover', '🧿': 'compass', '🌠': 'star', '🥾': 'boots', '📷': 'magnifier', '🤝': 'deed',
  '🔥': 'flame', '☄️': 'flame', '👟': 'shoe', '💎': 'tab-cards', '🔮': 'mystery', '👑': 'star', '🎯': 'tab-quests', '🏅': 'done',
  '🏆': 'crown', '🌳': 'nature', '🏪': 'local', '😇': 'deed', '📅': 'weekly', '⭐': 'star', '🌟': 'cape', '🏔️': 'view', '🌈': 'tab-map',
};
const feedSticker = (f) => (f.icon === 'camera' ? 'magnifier' : /^[a-z-]+$/.test(f.icon) ? f.icon : OLD_FEED_ICONS[f.icon] || 'explore');
const avatarSticker = () => AVATARS[state.player?.avatar] || goods(state.player?.avatar)?.sticker || 'explore';
// A hat from the shop comes first, then the one your companion grew into, then your head gear (which gives its bonus either way).
const hatSticker = () => goods(state.wear.hat)?.sticker || (state.pal && stageOf(palWalked(state)).hat) || GEAR.find((g) => g.id === state.equipped.head)?.sticker;

// =============== XP & progress ===============
function gainXP(amount, reason) {
  const before = levelInfo(state.xp).level;
  state.xp += amount;
  const after = levelInfo(state.xp).level;
  for (let L = before + 1; L <= after; L++) onLevelUp(L);
  renderHUD();
  return amount;
}

function earnCoins(n) { state.coins += n; renderHUD(); }

const reward = (name, colour, title, sub) => `<div class="hue" style="--c:${colour}"><span>${sticker(name)}</span><div><b>${esc(title)}</b>${esc(sub)}</div></div>`;
function onLevelUp(L) {
  const unlocked = GEAR.filter((g) => g.level === L);
  for (const g of unlocked) if (!state.equipped[g.slot]) state.equipped[g.slot] = g.id;
  addFeed('star', `Reached level ${L}`);
  showModal(`${confetti()}
    <h1 class="burst-title">Level up!</h1>
    <div class="burst-main">
      <div class="level-badge" aria-label="Level ${L}"><b class="${L > 99 ? 'long' : ''}">${L}</b>${sticker('star')}${sticker('star')}</div>
      <div class="rewards">${unlocked.map((g) => reward(g.sticker, '#1c7a3e', g.name, `New gear, ${g.bonus}`)).join('')}${reward('star', '#4335d6', '1 skill point', 'Spend it on any skill path')}</div>
    </div>
    <div class="burst-actions">
      <button class="btn dark block" data-go-me>Spend skill point</button>
      <button class="btn block" data-close>Later</button>
    </div>`, (root, close) => {
    root.querySelector('[data-go-me]').onclick = () => { close(); showScreen('me'); };
  }, { look: 'burst', style: '--c:var(--accent)' });
}

// celebrate: show new medals full screen (after a quest). Otherwise a small note, so walking isn't interrupted.
function checkAchievements({ celebrate = false } = {}) {
  const won = [];
  for (const a of ACHIEVEMENTS) {
    if (!state.achievements[a.id] && a.count(state) >= a.goal) {
      state.achievements[a.id] = Date.now();
      addFeed(a.sticker, `Earned the ${a.name} medal`);
      won.push(a);
    }
  }
  if (!won.length) return;
  if (celebrate) showMedals(won);
  else won.forEach((a) => toast(`${sticker(a.sticker)}<span>New medal: <b>${esc(a.name)}</b></span>`));
  gainXP(25 * won.length);
}

function showMedals(won) {
  const [first] = won;
  showModal(`${confetti()}
    <h1 class="burst-title">${won.length === 1 ? 'New medal!' : `${won.length} new medals!`}</h1>
    <div class="burst-main"><div class="won-medals ${won.length === 1 ? 'one' : won.length > 4 ? 'many' : ''}">${won.map((a, i) => `<div class="medal-item" style="--i:${i}">${medalHTML(a)}<b>${esc(a.name)}</b><span>${esc(a.desc)}</span></div>`).join('')}</div></div>
    <div class="pills"><span class="pill">${sticker('star')}+${25 * won.length} XP</span></div>
    <div class="burst-actions"><button class="btn dark block" data-close>Nice!</button></div>`,
  null, { look: `burst r-${first.hue}` });
}

// =============== Location ===============
function getPos() { return pos; }

function setPosition(p, { simulated = false } = {}) {
  pos = { lat: p.lat, lng: p.lng, acc: p.acc ?? 10, ts: Date.now() };
  needFix = false;
  state.lastPos = { lat: pos.lat, lng: pos.lng };
  trackWalk(pos, simulated);
  const first = !mapReady;
  if (first) startMap();
  if (first) renderHUD(); // dresses your companion on the new map
  MapView.setMe(pos);
  if (state.wear.trail) MapView.dropLeaves(pos);
  markReady();
  const st = $('#gps-status');
  if (state.settings.simulate) { st.textContent = 'Test mode: tap the map to move'; st.classList.remove('ok'); }
  else if (pos.acc > 60) { st.textContent = `Weak GPS (±${Math.round(pos.acc)} m)`; st.classList.remove('ok'); }
  else st.classList.add('ok');
  ensureQuests(state, pos).then((changed) => {
    // Off-theme places pop up when you're within 1 km (checked every ~100 m of movement).
    let found = false;
    if (changed || !lastRevealPos || haversine(lastRevealPos, pos) > 100) {
      lastRevealPos = { ...pos };
      found = revealNearby(state, pos);
      if (found && !changed && !state.settings.quietNearby) toast(`${sticker('explore')}New quest nearby! Check the map.`);
    }
    if (changed || found) { save(); refreshQuests(); }
    checkSky();
  });
  checkTrail();
  if (selectedQuestId) renderSheet();
  if (walkOpen) renderWalk();
  // GPS reports about once a second. Redraw and save only once you've moved.
  if (!lastDrawPos || simulated || haversine(lastDrawPos, pos) > 10) {
    lastDrawPos = { ...pos };
    refreshQuests();
    save();
  }
}

function trackWalk(p, simulated) {
  const today = dayKey();
  if (state.walk.day !== today) { state.walk.day = today; state.walk.todayM = 0; }
  if (!simulated && p.acc > 35) return; // too inaccurate to count
  if (!lastWalkPos) { lastWalkPos = { ...p }; return; }
  const d = haversine(lastWalkPos, p);
  const dt = Math.max(1, (p.ts - lastWalkPos.ts) / 1000);
  if (simulated) {
    if (d > 600) { lastWalkPos = { ...p }; return; } // big jumps in test mode are teleports
  } else {
    if (d < 8) return; // GPS jitter: wait until we've really moved
    if (d / dt > 7) { lastWalkPos = { ...p }; return; } // faster than a run: probably a vehicle
  }
  lastWalkPos = { ...p };
  state.walk.totalM += d;
  state.walk.todayM += d;
  state.walk.sinceDropM += d;
  walkXPCarry += (d / 1000) * walkXPPerKm(state);
  if (walkXPCarry >= 1) { const x = Math.floor(walkXPCarry); walkXPCarry -= x; gainXP(x); }
  while (state.walk.sinceDropM >= DROP_EVERY_M) {
    state.walk.sinceDropM -= DROP_EVERY_M;
    itemDrop();
  }
  const { grew, items } = walkPal(state, d);
  for (let i = 0; i < items; i++) giveItem(rollItem(), 'Your companion found');
  if (grew) {
    addFeed(avatarSticker(), `Your companion grew into ${grew.id === 'explorer' ? 'an explorer' : 'a champion'}`);
    showModal(confetti() + grewHTML(state, grew), null, { look: 'burst r-legendary' });
  }
  const eggs = walkEggs(state, d);
  if (eggs.found) {
    const name = eggs.found.name.toLowerCase();
    addFeed(eggs.found.sticker, `Found a ${name} while walking`);
    toast(`${sticker(eggs.found.sticker)}<span>You found a <b>${name}</b>! Keep walking to hatch it.</span>`, 3200);
  }
  if (eggs.ready) toast(`${sticker('egg1')}<span>${eggs.ready === 1 ? 'An egg is ready to hatch! It’s' : `${eggs.ready} eggs are ready to hatch! They’re`} in <b>Me</b>.</span>`, 3500);
  if (walkWeek(state, d)) {
    addFeed('shoe', `Walked ${fmtDist(GOAL_M)} this week and got ${GOAL_COINS} coins`);
    showModal(`${confetti()}<h1 class="burst-title">${fmtDist(GOAL_M)} this week!</h1>
      <div class="burst-main"><div class="loot">${sticker('shoe')}</div><p class="burst-text">You reached your weekly walking goal.</p></div>
      <div class="pills"><span class="pill">${sticker('coin')}+${GOAL_COINS} coins</span></div>
      <div class="burst-actions"><button class="btn dark block" data-close>Nice!</button></div>`, null, { look: 'burst r-uncommon' });
  }
  checkAchievements();
  renderHUD();
}

function itemDrop() {
  const found = [rollItem()];
  if (Object.values(state.equipped).includes('pack') && Math.random() < 0.35) found.push(rollItem());
  if (Math.random() < 0.1 * state.skillsSpent.explorer) found.push(rollItem());
  found.forEach((id) => giveItem(id));
}
function giveItem(id, who = 'Found') {
  state.items[id] = (state.items[id] || 0) + 1;
  addFeed(ITEMS[id].sticker, `${who} ${ITEMS[id].name} while walking`);
  toast(`${sticker(ITEMS[id].sticker)}<span>${who} <b>${ITEMS[id].name}</b> while walking!</span>`);
}

let watchId = null;
function startGeolocation() {
  if (state.settings.simulate) {
    const p = state.lastPos || DEFAULT_POS;
    setPosition(p, { simulated: true });
    return;
  }
  if (!navigator.geolocation) { askTestMode('This browser has no location access.'); return; }
  $('#gps-status').textContent = 'Finding you…';
  watchId = navigator.geolocation.watchPosition(
    (g) => setPosition({ lat: g.coords.latitude, lng: g.coords.longitude, acc: g.coords.accuracy }),
    (err) => {
      console.warn('geo error', err);
      if (!pos) askTestMode(err.code === 1
        ? 'Quests check that you’re there, so the game needs to see where you are.'
        : 'Your phone couldn’t find you. Try again somewhere with a clear view of the sky.', err.code === 1);
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
  );
}

function askTestMode(reason, denied = false) {
  const steps = ['Open <b>Settings</b> on your iPhone', 'Tap <b>Privacy &amp; Security</b>, then <b>Location Services</b>', 'Choose <b>Safari Websites</b>', 'Pick <b>While Using</b>'];
  showModal(`
    <div class="modal-hero">${sticker('tab-map')}</div>
    <h2>${denied ? 'Turn on your location' : 'Can’t find you yet'}</h2>
    <p class="muted">${esc(reason)}</p>
    ${denied ? `<ol class="steps">${steps.map((s) => `<li><span>${s}</span></li>`).join('')}</ol>` : ''}
    <div class="modal-actions"><button class="btn primary block" data-retry>Try again</button></div>
    <button class="just-looking" data-test>${sticker('fox')}<div><b>Just looking?</b>Move by tapping the map.</div><u>Test mode</u></button>`, (root, close) => {
    root.querySelector('[data-test]').onclick = () => { close(); setSimulate(true); };
    root.querySelector('[data-retry]').onclick = () => { close(); startGeolocation(); };
  });
}

function setSimulate(on) {
  state.settings.simulate = on;
  save(true);
  if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; }
  lastWalkPos = null;
  startGeolocation();
  renderScreen();
}

// =============== Map ===============
// The map goes dark after sunset, unless that's turned off in Settings.
const nightNow = () => !state.settings.alwaysDay && !!pos && isDark(pos);
function showNight() {
  const dark = nightNow();
  $('#app').classList.toggle('night-map', dark);
  MapView.setNight(dark);
}

function startMap() {
  mapReady = true;
  MapView.initMap($('#map'), pos, {
    avatar: stickerSrc(avatarSticker()),
    radius: COMPLETE_RADIUS_M,
    dark: nightNow(),
    onTap: (p) => {
      if (selectedQuestId) { closeSheet(); return; }
      if (walkOpen) { closeWalk(); return; }
      if (state.settings.simulate) setPosition({ ...p, acc: 5 }, { simulated: true });
    },
  }).then(() => {
    MapView.setMe(pos);
    refreshQuests();
    MapView.layUnderPins($('#weather'));
    drawTrail();
    drawWalk();
  }).catch((e) => {
    console.warn('Map failed', e);
    $('#gps-status').textContent = 'The map didn’t load. Check your connection and reopen the game.';
    $('#gps-status').classList.remove('ok');
  });
}

// Pins you can capture right now bounce gently.
function markReady() {
  if (!mapReady || !pos) return;
  MapView.setNear((q) => (state.completed[q.id] ? null : {
    metres: distanceTo(q), away: inRange(q) ? hereText(q) : fmtDist(distanceTo(q)), ready: inRange(q), part: inRange(q) ? captureNow(state, q).part : null, name: q.place || questType(q), hue: (CATS[q.cat] || CATS.explore).deep,
  }));
}

function refreshQuests() {
  if (mapReady) MapView.setQuests(allQuests(state).filter(passesFilters), state.completed, (q) => selectQuest(q.id));
  markReady();
  if (screen === 'quests') renderQuests();
  renderExplore();
}

// =============== Explore (swipe through quest cards over the map) ===============
const KM_ANY = 11;
const kmOf = (v) => (v >= KM_ANY ? null : v * 0.5);
const TIERS = [['daily', 'Daily', 'tab-quests'], ['weekly', 'Weekly', 'weekly'], ['global', 'Anywhere', 'explore'], ['todo', 'Not done', 'mystery']];
// A rough walking time at 5 km an hour.
const walkTime = (km) => {
  const min = Math.round((km * 12) / 5) * 5;
  return min < 60 ? `about a ${Math.max(5, min)} minute walk` : `about ${min === 60 ? '1 hour' : `${Math.round(min / 30) / 2} hours`} on foot`;
};
function filters() {
  if (!state.settings.filters) state.settings.filters = { types: [], tiers: [], km: KM_ANY };
  return state.settings.filters;
}
function passesFilters(q) {
  const f = filters();
  if (f.types.length && !f.types.includes(questType(q))) return false;
  const tierSel = f.tiers.filter((t) => t !== 'todo');
  if (tierSel.length && !tierSel.includes(q.tier)) return false;
  if (f.tiers.includes('todo') && state.completed[q.id]) return false;
  const km = kmOf(f.km);
  if (km != null && q.lat != null && pos && haversine(pos, q) > km * 1000) return false;
  return true;
}

const byDistance = (a, b) => (!!state.completed[a.id] - !!state.completed[b.id]) || ((distanceTo(a) ?? 0) - (distanceTo(b) ?? 0));
const whereText = (q) => {
  const d = distanceTo(q);
  return q.lat == null ? 'Anywhere' : d == null ? '—' : inRange(q) ? 'You’re here' : fmtDist(d);
};

const explore = { open: false, ids: [], sig: '', row: null, moveTimer: 0 };
const exploreQuest = () => findQuest(state, explore.ids[explore.row?.index]);

function renderExplore() {
  const shown = allQuests(state).filter(passesFilters);
  $('#btn-explore-count').textContent = shown.filter((q) => !state.completed[q.id]).length || '';
  if (!explore.open) return;

  // While someone is swiping, walking only updates the distances. Cards are dealt again when the set of quests changes.
  const sig = shown.map((q) => q.id + (state.completed[q.id] ? '✓' : '')).sort().join();
  if (sig === explore.sig) {
    $$('#ex-cards [data-where]').forEach((el) => { el.textContent = whereText(findQuest(state, el.dataset.where)); });
    updateExploreButton();
    return;
  }
  const keep = explore.sig ? exploreQuest()?.id : null;
  explore.sig = sig;
  const list = [...shown.filter((q) => q.lat != null).sort(byDistance), ...shown.filter((q) => q.lat == null).sort(byDistance)];
  explore.ids = list.map((q) => q.id);
  $('#ex-cards').innerHTML = list.map((q) => tradingCard({
    name: questSticker(q), title: q.title, style: catHue(q.cat),
    tag: state.completed[q.id] ? 'Done' : `+${questXP(state, q)} XP`,
    foot: `<div><b data-where="${esc(q.id)}">${whereText(q)}</b>${q.lat == null ? 'you like' : inRange(q) ? 'right now' : 'away'}</div><div><b>${q.tier === 'weekly' ? timeLeftWeek() : timeLeftToday()}</b>left</div>`,
    attrs: `data-exq="${esc(q.id)}"`,
  })).join('');
  const empty = $('#ex-empty');
  empty.classList.toggle('hidden', list.length > 0);
  empty.innerHTML = `${sticker('explore')}<div>${allQuests(state).length ? 'No quests match these filters.' : pos ? 'Finding quests near you…' : 'Waiting for your location…'}</div>`;
  $('#ex-go').classList.toggle('hidden', !list.length);
  $$('#ex-cards [data-exq]').forEach((b, i) => (b.onclick = () => {
    if (i !== explore.row.index) explore.row.go(i); else openQuest(findQuest(state, b.dataset.exq));
  }));
  explore.row.go(Math.max(0, explore.ids.indexOf(keep)), false);
  explore.row.refresh();
}

function renderExploreFilters() {
  const f = filters();
  const all = allQuests(state);
  const km = kmOf(f.km);
  $('#ex-range').value = f.km;
  $('#ex-range').style.setProperty('--p', (f.km - 1) / (KM_ANY - 1));
  $('#ex-km-label').textContent = km == null ? 'Any distance' : `Up to ${fmtDist(km * 1000)}`;
  $('#ex-walk').textContent = km == null ? '' : walkTime(km);
  const n = all.filter(passesFilters).length;
  $('#ex-apply').textContent = n ? `Show ${n} quest${n === 1 ? '' : 's'}` : 'No quests match';
  $('#ex-km').textContent = km == null ? 'Filters' : fmtDist(km * 1000);
  $('#ex-filter').classList.toggle('active', km != null || f.tiers.length > 0);
  $('#ex-tiers').innerHTML = TIERS.map(([id, label, name]) => `<button class="${f.tiers.includes(id) ? 'active' : ''}" data-tier="${id}" aria-pressed="${f.tiers.includes(id)}">${sticker(name)}${label}</button>`).join('');
  $$('#ex-tiers [data-tier]').forEach((b) => (b.onclick = () => {
    const t = b.dataset.tier;
    f.tiers = f.tiers.includes(t) ? f.tiers.filter((x) => x !== t) : [...f.tiers, t];
    applyFilters();
  }));

  // Every type in today's and this week's quests, plus any still selected.
  const names = {};
  all.forEach((q) => { names[questType(q)] ??= placeSticker(q); });
  f.types.forEach((t) => { names[t] ??= 'explore'; });
  const pill = (type, name, label, on) => `<button class="ex-pill ${on ? 'active' : ''}" data-type="${esc(type)}" aria-pressed="${on}">${sticker(name)}${esc(label)}</button>`;
  const box = $('#ex-types');
  const x = box.scrollLeft;
  box.innerHTML = pill('', 'explore', 'All', !f.types.length) + Object.keys(names).sort().map((t) => pill(t, names[t], t, f.types.includes(t))).join('');
  box.scrollLeft = x;
  $$('[data-type]', box).forEach((b) => (b.onclick = () => {
    const t = b.dataset.type;
    f.types = !t ? [] : f.types.includes(t) ? f.types.filter((v) => v !== t) : [...f.types, t];
    applyFilters();
  }));
}

function applyFilters() {
  save();
  renderExploreFilters();
  refreshQuests();
}

function updateExploreButton() {
  const q = exploreQuest();
  if (!q) return;
  $('#ex-go').textContent = state.completed[q.id] ? 'View your card' : q.lat == null ? 'Open quest' : inRange(q) ? 'You’re here! Capture it' : 'Take me there';
}

// The button under the cards: walking directions, or the quest itself once you're there.
function goToQuest(q) {
  if (state.completed[q.id]) showCard(foundCards(state).find((c) => c.questId === q.id));
  else if (q.lat != null && !inRange(q)) openDirections(q);
  else openQuest(q);
}
const openDirections = (q) => window.open(`https://maps.apple.com/?daddr=${q.lat},${q.lng}&dirflg=w`, '_blank');

// Show a quest's pin in the part of the map left between two things covering it.
function focusOnMap(q, above, below) {
  const map = $('#map').getBoundingClientRect();
  const free = (above.getBoundingClientRect().bottom + below.getBoundingClientRect().top) / 2;
  MapView.focusQuest(q, free + 30 - (map.top + map.height / 2));
}

function openQuest(q) {
  if (!q) return;
  if (q.lat == null) { openAnywhere(q); return; }
  showScreen('map');
  selectQuest(q.id);
}

function setExplore(open) {
  explore.open = open;
  explore.sig = '';
  $('#explore').classList.toggle('hidden', !open);
  $('#screen-map').classList.toggle('exploring', open);
  toggleFilterPanel(false);
  if (open) { closeSheet(); closeWalk(); renderExploreFilters(); renderExplore(); }
  else { clearTimeout(explore.moveTimer); MapView.focusQuest(null); $('#ex-cards').innerHTML = ''; }
}

function toggleFilterPanel(on) {
  $('#ex-panel').classList.toggle('hidden', !on);
  $('#ex-filter').setAttribute('aria-expanded', on);
}

function bindExplore() {
  explore.row = swipeRow($('#ex-cards'), {
    onCenter: () => {
      updateExploreButton();
      // Move the map once the swipe settles, so a long swipe doesn't chase every card.
      clearTimeout(explore.moveTimer);
      explore.moveTimer = setTimeout(() => {
        const q = exploreQuest();
        if (!q || !explore.open) return;
        focusOnMap(q, $('.ex-top'), $('.ex-bottom'));
      }, 160);
    },
  });
  $('#btn-explore').onclick = () => setExplore(true);
  $('#ex-close').onclick = () => setExplore(false);
  $('#ex-go').onclick = () => { const q = exploreQuest(); if (q) goToQuest(q); };
  $('#ex-filter').onclick = () => toggleFilterPanel($('#ex-panel').classList.contains('hidden'));
  $('#ex-apply').onclick = () => toggleFilterPanel(false);
  $('#ex-range').addEventListener('input', (e) => { filters().km = +e.target.value; applyFilters(); });
  $('#ex-reset').onclick = () => { state.settings.filters = { types: [], tiers: [], km: KM_ANY }; applyFilters(); };
  window.addEventListener('resize', () => explore.open && explore.row.refresh());
}

function selectQuest(id) {
  if (explore.open) setExplore(false);
  closeWalk();
  selectedQuestId = id;
  $('#screen-map').classList.add('has-sheet');
  sheetSig = '';
  renderSheet();
  focusOnMap(findQuest(state, id), $('#hud'), $('#map-sheet'));
}

function closeSheet() {
  if (selectedQuestId) MapView.focusQuest(null);
  selectedQuestId = null;
  $('#map-sheet').classList.add('hidden');
  $('#screen-map').classList.remove('has-sheet');
}

function distanceTo(q) { return pos && q.lat != null ? haversine(pos, q) : null; }
function inRange(q, p = pos) {
  if (q.lat == null) return true;
  if (!p) return false;
  const slack = Math.min(p.acc || 0, 40);
  return haversine(p, q) <= COMPLETE_RADIUS_M + slack;
}

// Text at the top of the pop-up, such as "Weekly nature quest".
function questKind(q) {
  const cat = q.cat === 'animal' ? 'Animal' : CATS[q.cat]?.label || 'Explore';
  if (q.when) return `${q.when} quest`;
  const prefix = q.tier === 'weekly' ? 'Weekly ' : q.nearby ? 'Nearby ' : '';
  return `${prefix}${prefix ? cat.toLowerCase() : cat} quest`;
}

// A time quest has a set end. A weather quest lasts as long as the weather does.
const closesIn = (q) => (q.id.includes(':W:') ? 'Soon' : clock(q.until));

// The quest pop-up: a short trading card. Used over the map, and in a dialog for quests you can do anywhere.
function questPopHTML(q) {
  const done = state.completed[q.id];
  return `
    <div class="qp-frame">
      <div class="qp-top"><span>${questKind(q)}</span>${done ? '' : coinPill(questCoins(q))}<button class="round-btn" data-close aria-label="Close">${icon('close')}</button></div>
      <div class="qp-art">${sticker(questSticker(q))}<h3>${esc(q.title)}</h3></div>
      <div class="qp-body">
        <p>${esc(q.desc)}</p>
        <dl class="qp-stats">
          <div><dt>${done ? 'Status' : q.lat == null ? 'Where' : 'Distance'}</dt><dd>${done ? 'Done' : whereText(q)}</dd></div>
          <div><dt>${q.until ? 'Ends' : 'Ends in'}</dt><dd>${q.until ? closesIn(q) : q.tier === 'weekly' ? timeLeftWeek() : timeLeftToday()}</dd></div>
          <div><dt>Reward</dt><dd>${questXP(state, q)} XP</dd></div>
        </dl>
        ${done || q.lat == null ? '' : captureBar(q)}
        <div class="qp-actions">
          ${done ? '<button class="btn qp-main" data-view>View your card</button>'
            : q.lat == null ? `<button class="btn qp-main" data-go>${icon('check')}Mark done</button>`
            : inRange(q) ? (captureNow(state, q).won ? `<button class="btn qp-main" disabled>${icon('check')}Pairs found</button>` : '<button class="btn qp-main" data-go>Find the pairs</button>')
            : `<button class="btn qp-main" data-dir>${icon('directions')}Get directions</button>`}
        </div>
      </div>
    </div>`;
}

function bindQuestPop(root, q, close) {
  const on = (sel, fn) => root.querySelector(sel)?.addEventListener('click', fn);
  on('[data-close]', () => close());
  on('[data-go]', () => { close(); checkIn(q); });
  on('[data-dir]', () => openDirections(q));
  on('[data-view]', () => { close(); showCard(foundCards(state).find((c) => c.questId === q.id)); });
}

let sheetSig = '';
function renderSheet() {
  const q = findQuest(state, selectedQuestId);
  if (!q) { closeSheet(); return; }
  // Leave the buttons alone when nothing on the card changed, so a tap is never lost to a GPS update.
  const sig = [q.id, whereText(q), timeLeftToday(), !!state.completed[q.id], captureNow(state, q).won].join();
  if (sig === sheetSig) return;
  sheetSig = sig;
  const sheet = $('#map-sheet');
  sheet.classList.remove('hidden');
  sheet.style.cssText = catHue(q.cat);
  sheet.innerHTML = questPopHTML(q);
  bindQuestPop(sheet, q, closeSheet);
}

function openAnywhere(q) {
  showModal(questPopHTML(q), (root, close) => bindQuestPop(root, q, close), { look: 'pop', style: catHue(q.cat) });
}

// =============== Completing a quest ===============
// Being at the pin is the proof. A quest at a place needs two things, in either order: time spent there
// (see capture.js) and the pairs game. An anywhere quest only needs the game.
function checkIn(q) {
  if (state.completed[q.id] || !canFinish(q)) return;
  if (q.lat == null) {
    playPairs(q, () => 'Match all six pairs to finish your quest.', (firstTry) => completeQuest(q, { bonus: firstTry ? FIRST_TRY_COINS : 0 }));
    return;
  }
  playPairs(q, () => `<span data-cap-note="${esc(q.id)}">${captureNote(q)}</span>`, (firstTry) => {
    pairsWon(state, q, firstTry);
    save(true);
    if (!captureNow(state, q).full) openQuest(q); // shows how much longer to stay
    finishCaptures();
  });
}

const minutes = (q) => { const m = captureMs(q) / 60e3; return `${m} minute${m === 1 ? '' : 's'}`; };
const hereText = (q) => { const c = captureNow(state, q); return c.full ? 'captured!' : clockLeft(c.left); };
function captureLabel(q) {
  const c = captureNow(state, q);
  if (c.full) return 'Captured!';
  if (inRange(q)) return 'Capturing, stay close';
  return c.part ? 'Paused, go back to the pin' : `Stay ${minutes(q)} to capture it`;
}
function captureNote(q) {
  const c = captureNow(state, q);
  if (c.full) return 'Captured! Match all six pairs to finish your quest.';
  return inRange(q) ? `Capturing, <b>${clockLeft(c.left)}</b> to go. Match all six pairs while you wait.` : 'You’ve moved too far away. Head back to the pin to keep capturing.';
}
const captureBar = (q) => {
  const c = captureNow(state, q);
  return `<div class="cap" data-cap="${esc(q.id)}"><div><span>${captureLabel(q)}</span><b>${clockLeft(c.left)}</b></div><div class="pal-bar"><i style="width:${c.part * 100}%"></i></div></div>`;
};

// Once a second: count the time at each pin you're near, and show it wherever it's on screen.
const SAVE_EVERY = 5;
let needFix = false; // back from a locked phone, and not sure yet that you're still there
let unsaved = 0;
function captureTick() {
  if (document.hidden || !pos || needFix) return;
  const open = allQuests(state).filter((q) => q.lat != null && !state.completed[q.id]);
  const { filled, changed } = countCaptures(state, open, (q) => inRange(q));
  const here = open.some((q) => inRange(q));
  if (changed || filled.length || (here && ++unsaved >= SAVE_EVERY)) { unsaved = 0; save(); }
  if (here || changed) { markReady(); showCaptures(); }
  for (const q of filled) if (!captureNow(state, q).won && !$('[data-cap-note]')) toast(`${sticker(questSticker(q))}<span><b>Captured!</b> Now find the pairs to finish it.</span>`, 3200);
  finishCaptures();
}
function showCaptures() {
  $$('[data-cap]').forEach((el) => {
    const q = findQuest(state, el.dataset.cap);
    if (!q) return;
    const c = captureNow(state, q);
    $('span', el).textContent = captureLabel(q);
    $('b', el).textContent = clockLeft(c.left);
    $('i', el).style.width = `${c.part * 100}%`;
  });
  $$('[data-cap-note]').forEach((el) => {
    const q = findQuest(state, el.dataset.capNote);
    if (q) el.innerHTML = captureNote(q);
  });
}
// Quests with their time up and their pairs found, one at a time and never over another screen.
let finishing = false;
async function finishCaptures() {
  if (finishing || $('.overlay:not(.hidden)')) return;
  const q = allQuests(state).find((x) => {
    const c = x.lat != null && !state.completed[x.id] && captureNow(state, x);
    return c && c.full && c.won;
  });
  if (!q) return;
  finishing = true;
  try { await completeQuest(q, { bonus: captureNow(state, q).won === 'first' ? FIRST_TRY_COINS : 0 }); } finally { finishing = false; }
}
// Coming back to the game: find out where you are before counting the time you were gone.
// Starting the watch again asks for a new reading, even if you haven't moved.
function recheckPosition() {
  if (watchId == null) return; // test mode, or no location yet
  needFix = true;
  navigator.geolocation.clearWatch(watchId);
  startGeolocation();
}

function canFinish(q) {
  if (q.until && q.until < Date.now()) { toast('That one has just closed. Look out for the next.'); refreshQuests(); return false; }
  if (!inRange(q)) { toast(`Get within ${fmtDist(COMPLETE_RADIUS_M)} of the pin first.`); return false; }
  return true;
}

// bonus: extra coins from the mini game. A quest that closes, or a GPS wobble, during the game doesn't cost you the win.
async function completeQuest(q, { prize = null, bonus = 0 } = {}) {
  if (state.completed[q.id]) return;

  const charm = !prize && (state.luckyCharm || 0) > 0;
  if (charm) state.luckyCharm--;
  const minRare = charm || !!prize; // a treasure chest always holds a Rare card or better
  const setsBefore = setsToClaim(state).length;
  const chestBefore = chestNow(state).ready;
  const rarity = rollRarity(state, q, { minRare });
  let xp = questXP(state, q) + rarityOf(rarity).xp;
  if (state.compassActive) { xp *= 2; state.compassActive = false; }

  coverMissedDays(); // before today counts
  const ts = Date.now();
  const card = {
    id: uid(), questId: q.id, title: q.title, cat: q.cat, tier: q.tier, rarity,
    place: q.place, lat: pos?.lat ?? q.lat ?? null, lng: pos?.lng ?? q.lng ?? null,
    ts, xp, located: q.lat != null, icon: q.icon || null, pin: q.pin || null,
  };
  state.cards.unshift(card);
  state.completed[q.id] = Date.now();
  freshStamp = q.id;
  const today = dayKey();
  const firstToday = !state.activeDays.includes(today);
  if (firstToday) state.activeDays.push(today);
  const coins = (prize?.coins ?? questCoins(q)) + bonus;
  const streakBonus = firstToday ? streakCoins(streak(state)) : 0;
  earnCoins(coins + streakBonus);
  addFeed(questSticker(q), `Completed “${q.title}” and pulled a ${rarityOf(rarity).name} card`, { cardId: card.id });
  save(true);

  closeSheet();
  refreshQuests();
  drawWalk();
  await revealCard(card, coins, streakBonus);
  await finishWalk(q);
  checkAchievements({ celebrate: true }); // before the level-up, whose button leaves for Me
  gainXP(xp);
  checkAchievements(); // medals for reaching a level
  if (!chestBefore && chestNow(state).ready) toast(`${sticker('chest')}<span>Today’s chest is ready! It’s in <b>Quests</b>.</span>`, 3500);
  if (setsToClaim(state).length > setsBefore) toast(`${sticker('tab-cards')}<span>You finished a card set! It’s in <b>Cards</b>.</span>`, 3500);
  save(true);
  renderScreen();
}

function cardHTML(c, { cls = '', foot = false, tag = false, el = 'button' } = {}) {
  return tradingCard({
    name: questSticker(c), title: c.title, hue: 'r-' + c.rarity, photoKey: c.photoKey, cls, el,
    tag: tag ? rarityOf(c.rarity).name : '',
    foot: foot ? statStrip(c) : '',
    attrs: el === 'button' ? `data-card="${c.id}" aria-label="${esc(c.title)}, ${rarityOf(c.rarity).name} card"` : '',
  });
}
function bindCards(root) {
  $$('[data-card]', root).forEach((b) => (b.onclick = () => showCard(foundCards(state).find((c) => c.id === b.dataset.card))));
}

// Photos on older cards load as their cards come near the screen.
const photoWatcher = new IntersectionObserver((entries) => entries.forEach(async ({ isIntersecting, target }) => {
  if (!isIntersecting) return;
  photoWatcher.unobserve(target);
  const url = await getPhotoURL(target.dataset.photo, !target.closest('.big'));
  if (url) target.style.backgroundImage = `url("${url}")`;
}), { rootMargin: '300px' });
function hydratePhotos(root) { $$('[data-photo]', root).forEach((el) => photoWatcher.observe(el)); }

function confetti() {
  // Kept to the edges so it never covers the title or the card.
  const spots = [[7, 11], [4, 3], [93, 4], [94, 17], [4, 25], [94, 30], [6, 39], [90, 45], [2, 66], [96, 71], [3, 52], [95, 57]];
  return `<div class="confetti" aria-hidden="true">${spots.map(([x, y], i) => `<i style="left:${x}%;top:${y}%;--i:${i}"></i>`).join('')}</div>`;
}

// The level bar on the win screen, filling from where it was to where this quest takes it.
function levelBar(gained) {
  const from = levelInfo(state.xp);
  const to = levelInfo(state.xp + gained);
  const up = to.level > from.level;
  return `<div class="win-level"><div><b>Level ${from.level}</b><span>${up ? `Level ${to.level} reached!` : `${to.need - to.into} XP to level ${to.level + 1}`}</span></div>
    <div class="xpbar"><div class="xpbar-fill" style="--from:${(from.into / from.need) * 100}%;width:${up ? 100 : (to.into / to.need) * 100}%"></div></div></div>`;
}

// The win: the card rises out of a torn pack.
function revealCard(card, coins, streakBonus) {
  const days = streak(state);
  return showModal(`${confetti()}
    <h1 class="burst-title">${rarityOf(card.rarity).name} card!</h1>
    <div class="burst-main">
      <div class="pack">
        <div class="pack-window">${cardHTML(card, { cls: 'big', foot: true, tag: true, el: 'div' })}</div>
        <div class="pack-front"><div>${sticker('explore')}<b>IRL Quests</b></div></div>
      </div>
    </div>
    <div class="pills">
      <span class="pill">${sticker('star')}+${card.xp} XP</span>
      <span class="pill">${sticker('coin')}+${coins}</span>
      <span class="pill">${sticker('flame')}${days} day${days === 1 ? '' : 's'}${streakBonus ? coinPill(`+${streakBonus}`) : ''}</span>
    </div>
    ${levelBar(card.xp)}
    <div class="burst-actions"><button class="btn dark block" data-close>Add to my cards</button></div>`,
  (root) => hydratePhotos(root), { look: `burst win r-${card.rarity}` });
}

// A card's details are on its back. The front waits behind it; a tap swaps them.
function cardBackHTML(c) {
  const r = rarityOf(c.rarity);
  const nth = foundCards(state).filter((x) => x.ts < c.ts).length + 1;
  const total = RARITIES.reduce((n, x) => n + x.weight, 0);
  const rows = [...(c.place && !c.title.includes(c.place) ? [['Place', c.place]] : []), ['Found', new Date(c.ts).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })],
    ['Earned', `${c.xp} XP`],
    ['Quest', `${CATS[c.cat]?.label || 'Explore'}${c.tier === 'weekly' ? ', weekly' : ''}`], ['Your card', `Number ${nth}`]];
  return `<div class="cb hue r-${c.rarity}"><div class="cb-frame">
    <h2>${esc(c.title)}</h2>
    <div class="cb-body">
      ${c.lat != null ? `<div class="cb-map"><div data-still></div><img src="./icons/pins/${questSticker(c)}.svg" alt=""></div>` : ''}
      ${statBars(c)}
      <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      <p>${c.rarity === 'common' ? 'More than half of all cards come out Common.' : `About 1 in ${Math.round(total / r.weight)} cards comes out ${r.name}.`}</p>
    </div></div></div>`;
}

function showCard(c) {
  if (!c) return;
  let clear = null;
  showModal(`
    <button class="btn card-share" data-share>${shareIcon()}Share</button>
    <button class="round-btn card-close" data-close aria-label="Close">${icon('close')}</button>
    <div class="card-view">
      <button class="flip" data-flip aria-label="${esc(c.title)}. Flip the card">
        <div class="flip-side front">${cardHTML(c, { cls: 'big', foot: true, tag: true, el: 'div' })}</div>
        <div class="flip-side back">${cardBackHTML(c)}</div>
      </button>
    </div>
    <p class="burst-text">Tap the card to flip it</p>
    <div class="burst-actions two">
      ${state.cards.length > 1 && state.cards.includes(c) ? '<button class="btn" data-compare>Compare</button>' : ''}
      ${c.lat != null ? '<button class="btn dark" data-where>Show on map</button>' : ''}
    </div>`, (root, close) => {
    hydratePhotos(root);
    const flip = $('[data-flip]', root);
    flip.onclick = () => { flip.classList.toggle('to-front'); flip.classList.add('moving'); };
    const still = $('[data-still]', root);
    if (still) clear = MapView.stillMap(still, c);
    $('[data-where]', root)?.addEventListener('click', () => { close(); showScreen('map'); MapView.flyTo(c); });
    $('[data-share]', root).onclick = () => { close(); openShare(c, { toast }); };
    $('[data-compare]', root)?.addEventListener('click', () => { close(); duels.compare(c); });
  }, { look: `burst card-look r-${c.rarity}` }).then(() => clear?.());
}

// =============== Duels ===============
const shop = createShop({ state, save, showModal, toast, addFeed, avatar: avatarSticker, onClose: () => renderScreen(),
  onChange: () => { if (!state.wear.trail) MapView.clearLeaves(); else if (pos) MapView.dropLeaves(pos); renderHUD(); renderScreen(); } });
const duels = createDuels({ state, save, gainXP, earnCoins, hydratePhotos, confetti, onClose: () => renderScreen(), findQuest: () => { showScreen('map'); setExplore(true); } });

const collection = createCollection({ state, save, showModal, toast, addFeed, confetti, cardHTML, hydratePhotos, onChange: () => renderHUD(), onClose: () => renderScreen() });

// =============== Sky quests: weather and time of day ===============
let askingWeather = false;
let skySig = '';
async function checkSky() {
  if (!pos) return;
  showNight();
  if (weatherIsOld(state.weather) && !askingWeather) {
    askingWeather = true;
    try { state.weather = await fetchWeather(pos); } catch (e) { console.warn('No weather', e); }
    // Whatever happened, wait a while before asking again.
    setTimeout(() => { askingWeather = false; }, 5 * 60000);
  }
  showWeather();
  const fresh = openSkyQuests(state, pos);
  for (const q of fresh) if (!state.settings.quietNearby) toast(`${sticker(q.pin)}<span>${q.when} quest open: <b>${esc(q.title)}</b></span>`, 3200);
  // Draw again only when something opened, closed or changed.
  const sig = allQuests(state).filter((q) => q.until).map((q) => q.id).join() + state.weather?.ts;
  if (sig === skySig) return;
  skySig = sig;
  save();
  refreshQuests();
}

function skyHTML() {
  if (!pos) return '';
  const { weather: w, rough, kind, night, times } = skyNow(state, pos);
  const look = rough ? 'rough' : night ? 'night' : kind && ['rain', 'snow', 'fog', 'cloud', 'wind'].includes(kind.id) ? kind.id : 'clear';
  const art = rough ? 'rain' : kind?.id || (night ? 'moon' : 'sun');
  const words = rough ? 'Rough weather' : kind?.now || (night ? 'Night' : w ? 'Dry' : 'Your sky today');
  const note = rough ? 'Stay in. Quests can wait.' : 'New quests open with the weather and the hour.';
  const chip = (t) => { const done = Object.keys(state.completed).some((id) => id === `day:${dayKey()}:T:${t.id}`); return `<div class="${done ? 'done' : t.open ? 'open' : t.over ? 'over' : ''}">${sticker(t.id)}<b>${t.name}</b><span>${done ? 'Done' : t.open ? 'Open now' : t.over ? 'Tomorrow' : clock(t.from)}</span></div>`; };
  return `<section class="sky sky-${look}"><div class="sky-now">${sticker(art)}<div><b>${w && !rough ? `${temperature(w.temp)}, ${words.toLowerCase()}` : words}</b><span>${note}</span></div></div><div class="sky-times">${times.map(chip).join('')}</div></section>`;
}
const temperature = (c) => (state.settings.miles ? `${Math.round(c * 1.8 + 32)}°F` : `${c}°`);

// What sits above the quest list: this week's trail, or the sky.
function renderSpecial() {
  const box = $('#quest-special');
  box.innerHTML = questTab === 'weekly' ? trailCardHTML() : questTab === 'global' ? skyHTML() : walkCardHTML();
  box.querySelector('[data-walk]')?.addEventListener('click', () => { showScreen('map'); openWalk(); });
  box.querySelector('[data-trail]')?.addEventListener('click', () => (trailStatus(state) === 'ready' ? beginTrail() : showTrail()));
}

// =============== Treasure trail ===============
const steps = (t) => `<div class="trail-steps">${Array.from({ length: STOPS }, (_, i) => `<i class="${t && (t.done || i < t.at) ? 'got' : t && i === t.at ? 'next' : ''}">${i === STOPS - 1 ? sticker(t?.done ? 'chest-open' : 'chest') : t && (t.done || i < t.at) ? icon('check') : i + 1}</i>`).join('')}</div>`;
function trailCardHTML() {
  const status = trailStatus(state);
  const t = status === 'ready' ? null : state.trail;
  const text = { ready: ['Treasure trail', `Follow ${STOPS} clues around your area to a chest.`, 'Start'], running: ['Treasure trail', `Clue ${t?.at + 1} of ${STOPS} is waiting.`, 'Open clue'], done: ['Trail finished!', 'A new one starts on Monday.', ''] }[status];
  return `<${text[2] ? 'button' : 'div'} class="trail-card" ${text[2] ? 'data-trail' : ''}><b>${text[0]}</b><p>${text[1]}</p>${steps(t)}${text[2] ? `<span class="trail-go">${text[2]}</span>` : ''}${sticker(status === 'done' ? 'chest-open' : 'chest', 'trail-chest')}</${text[2] ? 'button' : 'div'}>`;
}

function beginTrail() {
  if (!pos) { toast('Waiting for your location…'); return; }
  startTrail(state, pos);
  addFeed('chest', 'Started a treasure trail');
  save(true);
  drawTrail();
  renderScreen();
  showTrail();
}

let atStop = false; // so arriving is announced once
function drawTrail() {
  const on = trailStatus(state) === 'running';
  const t = state.trail;
  const fab = $('#btn-trail');
  fab.classList.toggle('hidden', !on);
  if (on) $('b', fab).textContent = `${t.at + 1}/${STOPS}`;
  MapView.setTrail(on ? { found: t.stops.slice(0, t.at), area: t.hint ? null : searchArea(goal(t)), spot: t.hint ? goal(t) : null } : null, () => showTrail());
  checkTrail();
}
function checkTrail() {
  const here = trailStatus(state) === 'running' && inRange(goal(state.trail));
  $('#btn-trail').classList.toggle('here', here);
  if (here && !atStop) toast(`${sticker('chest')}<span><b>You found it!</b> Tap the chest to open it.</span>`, 3500);
  atStop = here;
  const far = $('#modal [data-trail-far]');
  if (far && trailStatus(state) === 'running') far.textContent = trailFar();
}
const trailFar = () => { const s = goal(state.trail); return !pos ? 'Waiting for your location…' : inRange(s) ? 'You’re here!' : `${fmtDist(haversine(pos, s))} ${direction(pos, s)}`; };

function showTrail() {
  const t = state.trail;
  if (trailStatus(state) !== 'running') return;
  const s = goal(t);
  const here = inRange(s);
  const last = t.at === STOPS - 1;
  showModal(`<div class="qp-frame trail-pop">
      <div class="qp-top"><span>${last ? 'The last clue' : `Clue ${t.at + 1} of ${STOPS}`}</span><button class="round-btn" data-close aria-label="Close">${icon('close')}</button></div>
      <div class="trail-clue">${here ? sticker(last ? 'chest-open' : s.pin) : sticker('oldmap')}<p>${here ? (last ? 'You found the treasure!' : `You found it! ${esc(s.place || s.type)}`) : esc(s.clue)}</p></div>
      <div class="qp-body">
        ${steps(t)}
        <div class="trail-far"><span>${here ? 'Well done' : 'Distance'}</span><b data-trail-far>${trailFar()}</b></div>
        ${here ? `<button class="btn qp-main" data-found>${last ? 'Open the chest' : 'Get the next clue'}</button>`
          : `<button class="btn qp-main" data-look>Show where to search</button>
            <div class="trail-help">${t.hint ? '' : `<button data-hint ${state.coins < HINT_COST ? 'disabled' : ''}>Show the exact spot${coinPill(HINT_COST)}</button>`}<button data-swap>Can’t get there? Swap it</button></div>`}
      </div></div>`, (root, close) => {
    const on = (sel, fn) => root.querySelector(sel)?.addEventListener('click', fn);
    on('[data-found]', () => { close(); foundStop(); });
    const look = () => { close(); showScreen('map'); MapView.showArea(t.hint ? { ...goal(t), m: 120 } : searchArea(goal(t)), { top: 130, bottom: 190, left: 40, right: 40 }); };
    on('[data-look]', look);
    on('[data-hint]', () => { if (state.coins < HINT_COST) return; earnCoins(-HINT_COST); t.hint = true; save(true); drawTrail(); look(); });
    on('[data-swap]', () => { close(); swapStop(state, pos || t.from); save(true); drawTrail(); showTrail(); });
  }, { look: 'pop', style: '--c:#8a4b00' });
}

function foundStop() {
  const t = state.trail;
  const s = goal(t);
  if (trailStatus(state) !== 'running' || !inRange(s)) return;
  if (t.at === STOPS - 1) { openTreasure(t, s); return; }
  t.at++;
  t.hint = false;
  earnCoins(STOP_PRIZE.coins);
  addFeed(s.pin, `Found stop ${t.at} of a treasure trail`);
  toast(`${sticker('coin')}<span>+${STOP_PRIZE.coins} coins, +${STOP_PRIZE.xp} XP</span>`);
  gainXP(STOP_PRIZE.xp);
  save(true);
  drawTrail();
  showTrail();
}

// The chest: coins, an item, and a Rare card or better.
async function openTreasure(t, s) {
  t.done = Date.now();
  t.at = STOPS;
  const item = rollItem();
  state.items[item] = (state.items[item] || 0) + 1;
  addFeed('chest', `Finished a treasure trail and found ${ITEMS[item].name}`);
  save(true);
  drawTrail();
  await showModal(`${confetti()}
    <h1 class="burst-title">Treasure!</h1>
    <div class="burst-main"><div class="loot">${sticker('chest-open')}<div class="loot-row">
      <div class="hue" style="--c:#b36b00"><span>${sticker('coin')}</span><b>+${CHEST_PRIZE.coins}</b>Coins</div>
      <div class="hue" style="--c:#1c7a3e"><span>${sticker(ITEMS[item].sticker)}</span><b>${ITEMS[item].name}</b>Added to items</div>
      <div class="hue" style="--c:#4335d6"><span>${sticker('tab-cards')}</span><b>1 card</b>Rare or better</div></div></div></div>
    <div class="burst-actions"><button class="btn dark block" data-close>Open the card pack</button></div>`, null, { look: 'burst r-legendary' });
  completeQuest({ id: t.id, title: s.place ? `Treasure at ${s.place}` : 'Buried treasure', cat: 'mystery', pin: 'chest', tier: 'trail', xp: CHEST_PRIZE.xp, place: s.place, lat: s.lat, lng: s.lng }, { prize: CHEST_PRIZE });
}

// =============== A walk that joins quests ===============
let walkOpen = false; // the panel over the map
let walkPlans = []; // the walks on offer, until you start one
let walkPick = 0;
let walkSig = '';
const LEFT = ['', 'One quest to go', 'Two quests to go', 'Three quests to go'];
const walkWords = (m) => walkTime(m / 1000).replace(/^about /, '').replace(/^./, (c) => c.toUpperCase());

function walkCardHTML() {
  const now = routeNow(state);
  if (now && !now.next) return ''; // finished: a new one comes tomorrow
  const [plan] = now ? [] : planWalks(state, pos);
  if (!now && !plan) return '';
  return `<button class="group line tap walk-card" data-walk>${sticker('shoe')}<div class="row-main"><b>${now ? 'Your walk' : walkWords(plan.m)}</b><div class="row-sub">${now ? LEFT[now.stops.filter((s) => !s.done).length] : 'Joins up three quests'}</div></div>${coinPill(ROUTE_COINS)}${icon('next')}</button>`;
}

function openWalk() {
  if (explore.open) setExplore(false);
  closeSheet();
  if (!routeNow(state)?.next) {
    walkPlans = planWalks(state, pos);
    walkPick = 0;
    if (!walkPlans.length) return;
  }
  walkOpen = true;
  walkSig = '';
  $('#screen-map').classList.add('has-sheet');
  renderWalk();
  drawWalk();
  frameWalk();
}
function closeWalk() {
  if (!walkOpen) return;
  walkOpen = false;
  $('#walk-sheet').classList.add('hidden');
  $('#screen-map').classList.remove('has-sheet');
  drawWalk();
}
// The line and numbers on the map, and the button that brings the panel back.
function drawWalk() {
  const now = routeNow(state);
  const on = !!now?.next;
  const fab = $('#btn-walk');
  fab.classList.toggle('hidden', !on);
  if (on) $('b', fab).textContent = `${now.stops.filter((s) => s.done).length}/${now.stops.length}`;
  const plan = !on && walkOpen ? walkPlans[walkPick] : null;
  const number = (quests) => quests.map((q, i) => ({ lat: q.lat, lng: q.lng, n: i + 1 }));
  MapView.setRoute(on ? { points: now.points, stops: number(now.stops.map((s) => s.quest)) } : plan ? { points: [pos, ...plan.stops], stops: number(plan.stops) } : null);
}
function frameWalk() {
  const now = routeNow(state);
  const points = now?.next ? [pos, ...now.points.slice(1)] : [pos, ...walkPlans[walkPick].stops];
  const map = $('#map').getBoundingClientRect();
  MapView.showPlaces(points, { top: 150, bottom: map.bottom - $('#walk-sheet').getBoundingClientRect().top + 24, left: 48, right: 48 });
}
function renderWalk() {
  const now = routeNow(state);
  const on = !!now?.next;
  const plan = on ? null : walkPlans[walkPick];
  if (!on && !plan) { closeWalk(); return; }
  const stops = on ? now.stops : plan.stops.map((quest) => ({ quest, done: false }));
  const here = on && inRange(now.next);
  const sig = [on, walkPick, here, ...stops.map((s) => (s.done ? 'done' : whereText(s.quest)))].join();
  if (sig === walkSig) return; // so a tap is never lost to a GPS update
  walkSig = sig;
  const title = !on ? walkWords(plan.m) : here ? 'You made it!' : `Next: ${esc(now.next.place || now.next.title)}`;
  const sub = !on ? `About ${fmtDist(plan.m)}` : here ? 'Capture it to finish' : `${whereText(now.next)} away`;
  const buttons = !on ? `${walkPlans.length > 1 ? '<button class="btn" data-other>Another</button>' : ''}<button class="btn primary" data-begin>Start walking</button>`
    : `<button class="btn" data-end>End walk</button><button class="btn primary" data-on>${here ? `Capture it` : `${icon('directions')}Directions`}</button>`;
  const sheet = $('#walk-sheet');
  sheet.classList.remove('hidden');
  sheet.innerHTML = `<div class="walk-top">${sticker('shoe')}<div><b>${title}</b><span>${sub}</span></div>${coinPill(ROUTE_COINS)}<button class="round-btn" data-close aria-label="Close">${icon('close')}</button></div>
    <div class="walk-stops">${stops.map((s, i) => `<button data-stop="${i}" class="${s.done ? 'got' : on && s.quest === now.next ? 'next' : ''}" aria-label="Stop ${i + 1}, ${esc(s.quest.title)}">${sticker(questSticker(s.quest))}${s.done ? icon('check') : inRange(s.quest) ? 'Here' : whereText(s.quest)}</button>`).join('')}</div>
    <div class="walk-go">${buttons}</div>`;
  const tap = (sel, fn) => { const b = $(sel, sheet); if (b) b.onclick = fn; };
  tap('[data-close]', closeWalk);
  tap('[data-other]', () => { walkPick = (walkPick + 1) % walkPlans.length; renderWalk(); drawWalk(); frameWalk(); });
  tap('[data-begin]', () => {
    startRoute(state, plan, pos);
    save(true);
    renderWalk();
    drawWalk();
    toast(`${sticker('shoe')}<span>Finish all three for <b>${ROUTE_COINS} extra coins</b>. Take any streets you like.</span>`, 3200);
  });
  tap('[data-end]', () => { state.route = null; save(true); closeWalk(); drawWalk(); });
  tap('[data-on]', () => { if (here) openQuest(now.next); else openDirections(now.next); });
  $$('[data-stop]', sheet).forEach((b) => (b.onclick = () => openQuest(stops[+b.dataset.stop].quest)));
}
// After a quest: pays out if it was the walk's last stop, otherwise points to the next.
async function finishWalk(q) {
  const now = routeNow(state);
  if (!now?.stops.some((s) => s.quest.id === q.id)) return;
  if (now.next) { toast(`${sticker('shoe')}<span>Next on your walk: <b>${esc(now.next.place || now.next.title)}</b></span>`, 3000); return; }
  earnCoins(ROUTE_COINS);
  addFeed('shoe', `Finished a walk with three quests and got ${ROUTE_COINS} coins`);
  save(true);
  await showModal(`${confetti()}<h1 class="burst-title">Walk finished!</h1>
    <div class="burst-main"><div class="loot">${sticker('shoe')}<div class="loot-row">${now.stops.map((s) => `<div class="hue" style="${catHue(s.quest.cat)}"><span>${sticker(questSticker(s.quest))}</span><b>${esc(s.quest.place || s.quest.title)}</b></div>`).join('')}</div></div></div>
    <div class="pills"><span class="pill">${sticker('coin')}+${ROUTE_COINS} coins</span></div>
    <div class="burst-actions"><button class="btn dark block" data-close>Nice!</button></div>`, null, { look: 'burst r-rare' });
}

// =============== Eggs, and the weather on the map ===============
function showEggs(top) {
  openEggs(state, {
    closed: () => renderScreen(),
    onHatch: (id) => {
      const won = hatch(state, id);
      if (!won) return;
      addFeed(won.good?.sticker || won.egg.sticker, `Hatched a ${won.egg.name.toLowerCase()} and got ${won.good ? `the ${won.good.name}` : `${won.coins} coins`}`);
      save(true);
      renderHUD();
      showModal(confetti() + hatchedHTML(won), null, { look: `burst r-${won.good ? 'legendary' : 'epic'}` });
      showEggs(false);
    },
  }, top);
}
function showWeather() {
  const w = state.settings.hideWeather ? null : mapWeather(state);
  const now = $('#weather-now');
  $('#weather').className = `weather ${w ? w.look : 'hidden'}`;
  now.classList.toggle('hidden', !w);
  now.innerHTML = w ? `${sticker(w.look)}${w.name}, ${temperature(w.temp)}` : '';
}

// =============== Screens ===============
const RENDER = { quests: renderQuests, cards: renderCards, feed: renderFeed, me: renderMe };
const renderScreen = () => RENDER[screen]?.(); // only the visible screen is ever drawn

function showScreen(name) {
  if (name !== screen) {
    if (name === 'cards') { cardsView = 'showcase'; rarityFilter = null; }
    if (name === 'feed') { journalDay = null; journalMonth = null; }
  }
  screen = name;
  $('#app').dataset.screen = name;
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
  $$('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.screen === name));
  if (name === 'map') MapView.resize();
  renderScreen();
  social?.onScreen(name);
}

function renderHUD() {
  if (!state.player) return;
  const li = levelInfo(state.xp);
  $('#hud-avatar').innerHTML = sticker(avatarSticker());
  MapView.setAvatar(stickerSrc(avatarSticker()));
  const hat = hatSticker();
  MapView.setHat(hat && stickerSrc(hat));
  $('#hud-coins').textContent = state.coins;
  $('#hud-level').textContent = li.level;
  $('#hud-profile').style.setProperty('--p', `${(li.into / li.need) * 100}%`);
  $('#hud-streak').textContent = streak(state);
  $('#hud-walk').textContent = fmtDist(state.walk.day === dayKey() ? state.walk.todayM : 0);
}

// ---------- The daily chest ----------
function dayChestHTML() {
  const { goal, done, opened, ready, quests } = chestNow(state);
  const left = goal - done;
  return `<div class="day-chest hue ${ready ? 'ready' : ''}"><div class="stamps-head"><b>Today’s chest</b><span>${opened ? 'Opened' : ready ? 'Ready!' : `${left} more quest${left === 1 ? '' : 's'}`}</span></div>
    <div class="chest-row" style="--p:${goal ? done / goal : 0}">${quests.map((q) => `<div class="${state.completed[q.id] ? 'got' : ''} ${freshStamp === q.id ? 'fresh' : ''}">${sticker(placeSticker(q))}${state.completed[q.id] ? icon('check') : ''}</div>`).join('')}${sticker(opened ? 'chest-open' : 'chest', 'day-chest-pic')}</div>
    ${ready ? '<button class="btn dark block" data-chest>Open the chest</button>' : opened ? '<p>A new one comes tomorrow.</p>' : `<div class="chest-in">${coinPill(CHEST_COINS)}<span>and an item</span></div>`}</div>`;
}
function openDayChest() {
  const item = openChest(state);
  if (!item) return;
  addFeed('chest', `Opened the daily chest and found ${ITEMS[item].name}`);
  save(true);
  renderHUD();
  renderQuests();
  showModal(`${confetti()}<h1 class="burst-title">Today’s chest</h1>
    <div class="burst-main"><div class="loot">${sticker('chest-open')}<div class="loot-row">
      <div class="hue" style="--c:#b36b00"><span>${sticker('coin')}</span><b>+${CHEST_COINS}</b>Coins</div>
      <div class="hue" style="--c:#1c7a3e"><span>${sticker(ITEMS[item].sticker)}</span><b>${ITEMS[item].name}</b>Added to items</div></div></div></div>
    <div class="burst-actions"><button class="btn dark block" data-close>Nice!</button></div>`, null, { look: 'burst r-legendary' });
}

let freshStamp = null; // the quest just finished: its stamp lands the next time the strip is seen
const listNames = (names) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');
function renderQuests() {
  $$('#quest-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === questTab));
  const list = $('#quest-list');
  const quests = allQuests(state).filter((q) => q.tier === questTab);
  const doneN = quests.filter((q) => state.completed[q.id]).length;
  const strip = quests.length > 2; // one or two quests are easy to count in the list
  $('#quest-left').textContent = `${questTab === 'weekly' ? timeLeftWeek() : timeLeftToday()} left`;
  const themes = (ids) => listNames(ids.map((t) => THEMES[t].label));
  $('#quest-note').textContent = {
    daily: `Today’s places: ${themes(themesForDay())}.`,
    weekly: `This week’s places: ${themes(themesForWeek())}. Better cards too.`,
    global: 'Do these anywhere today. Good deeds count too.',
  }[questTab] + (quests.length && !strip ? ` ${doneN}\u00a0of\u00a0${quests.length}\u00a0done.` : '');
  const chest = questTab === 'daily' && quests.length > 0;
  $('#quest-progress').innerHTML = chest ? dayChestHTML() : strip ? stampStrip({ daily: 'Today', weekly: 'This week', global: 'Anywhere today' }[questTab], quests.map((q) => ({ name: placeSticker(q), done: !!state.completed[q.id], fresh: freshStamp === q.id })).sort((a, b) => b.done - a.done)) : '';
  $('[data-chest]')?.addEventListener('click', openDayChest);
  if (strip || chest) freshStamp = null;
  renderSpecial();
  $('#quest-social').innerHTML = social ? social.entry('quests') : '';
  if (!quests.length) {
    list.classList.remove('dares');
    list.innerHTML = `<div class="empty">${sticker('explore')}${pos ? 'Finding quests near you…' : 'Waiting for your location…'}</div>`;
    return;
  }
  const look = { weekly: questCard, global: dareCard }[questTab] || ticket;
  list.classList.toggle('dares', questTab === 'global');
  list.innerHTML = quests.slice().sort(byDistance).map((q) => look({
    name: placeSticker(q), title: q.title, cat: q.cat, xp: questXP(state, q), coins: questCoins(q), done: !!state.completed[q.id],
    sub: state.completed[q.id] ? `${questType(q)}, ${clock(state.completed[q.id])}` : `${questType(q)}, ${q.lat == null ? 'anywhere' : inRange(q) ? 'you’re here' : whereText(q)}`,
    attrs: `data-q="${esc(q.id)}"`,
  })).join('');
  $$('[data-q]', list).forEach((b) => (b.onclick = () => openQuest(findQuest(state, b.dataset.q))));
}
const clockFormat = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
const clock = (ts) => clockFormat.format(ts);

const RARITY_ORDER = RARITIES.map((r) => r.id);
const bestFirst = (a, b) => (RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity)) || (b.ts - a.ts);

function renderCards() {
  const root = $('#cards-content');
  const total = state.cards.length;
  if (!total) {
    root.innerHTML = `<div class="screen-head"><h1>Cards</h1></div>${social ? social.entry('cards') : ''}
      <div class="first-card"><div class="fan" aria-hidden="true"><div class="r-epic">${sticker('museum')}</div><div class="r-rare">${sticker('beach')}</div><div><div>${sticker('explore')}</div></div></div>
        <h2>Your first card is waiting</h2><p>Finish any quest to turn it over.</p><button class="btn primary" data-find>Find a quest</button></div>`;
    root.querySelector('[data-find]').onclick = () => { showScreen('map'); setExplore(true); };
    return;
  }
  const showcase = cardsView === 'showcase';
  const cards = state.cards.filter((c) => !rarityFilter || c.rarity === rarityFilter);
  const chips = `<div class="rarities">${RARITIES.map((r) => {
    const on = rarityFilter === r.id;
    return `<button class="hue r-${r.id} ${on ? 'active' : ''}" data-r="${r.id}" aria-pressed="${on}"><b>${state.cards.filter((c) => c.rarity === r.id).length}</b><span>${r.name}</span></button>`;
  }).join('')}</div>`;
  const none = `<div class="empty">${sticker('tab-cards')}No ${rarityFilter ? rarityOf(rarityFilter).name : ''} cards yet.</div>`;
  let deck = [];
  if (showcase) {
    // Best card in the middle to start, with a neighbour on each side.
    deck = cards.slice().sort(bestFirst).slice(0, 12);
    if (deck.length > 2) deck.splice(0, 2, deck[1], deck[0]);
  }
  root.innerHTML = `
    <div class="screen-head"><h1>${showcase ? 'Showcase' : 'All cards'}</h1><button class="link" data-view>${showcase ? `See all ${total}` : 'Showcase'}</button></div>
    ${showcase ? (deck.length ? `<div class="stage hue" id="stage"><div class="swipe" id="showcase">${deck.map((c) => cardHTML(c, { foot: true, tag: true })).join('')}</div></div>` : none) : ''}
    ${chips}
    ${showcase ? duels.entry() + collection.entry() : ''}
    ${showcase && social ? social.entry('cards') : ''}
    ${showcase
      ? `<h2>Latest</h2><div class="card-row">${state.cards.slice(0, 4).map((c) => cardHTML(c, { cls: 'mini' })).join('')}</div>`
      : cards.length ? `<div class="card-grid">${cards.map((c) => cardHTML(c, { foot: true, tag: true })).join('')}</div>` : none}`;
  root.querySelector('[data-view]').onclick = () => { cardsView = showcase ? 'all' : 'showcase'; rarityFilter = null; renderCards(); root.scrollTop = 0; };
  $$('[data-r]', root).forEach((b) => (b.onclick = () => { rarityFilter = rarityFilter === b.dataset.r ? null : b.dataset.r; renderCards(); }));
  bindCards(root);
  collection.bind(root);
  root.querySelector('[data-duel]')?.addEventListener('click', () => duels.open());
  if (deck.length) {
    const stage = $('#stage');
    const row = swipeRow($('#showcase'), { tilt: 7, onCenter: (i) => { stage.className = `stage hue r-${deck[i].rarity}`; } });
    $$('#showcase [data-card]').forEach((b, i) => (b.onclick = () => (i === row.index ? showCard(deck[i]) : row.go(i))));
    row.go(deck.length > 2 ? 1 : 0, false);
    row.refresh();
  }
  hydratePhotos(root);
}

// ---------- Journal: a calendar with a sticker for each day's best card ----------
function renderFeed() {
  const today = new Date();
  journalDay ??= dayKey(today);
  journalMonth ??= new Date(today.getFullYear(), today.getMonth(), 1);
  const y = journalMonth.getFullYear();
  const m = journalMonth.getMonth();
  const byDay = {};
  foundCards(state).forEach((c) => (byDay[dayKey(new Date(c.ts))] ??= []).push(c));
  const events = state.feed.filter((f) => !f.cardId && dayKey(new Date(f.ts)) === journalDay);
  const cards = byDay[journalDay] || [];
  const first = new Date(Math.min(Date.now(), state.player?.createdAt || Date.now(), ...foundCards(state).map((c) => c.ts)));
  const canPrev = journalMonth > first;
  const canNext = y < today.getFullYear() || m < today.getMonth();
  const blanks = (journalMonth.getDay() + 6) % 7; // weeks start on Monday
  const days = new Date(y, m + 1, 0).getDate();
  const cell = (d) => {
    const key = dayKey(new Date(y, m, d));
    const best = byDay[key]?.slice().sort(bestFirst)[0];
    const n = byDay[key]?.length || 0;
    return `<button class="day ${best ? `has hue r-${best.rarity}` : ''} ${key === journalDay ? 'on' : ''} ${key === dayKey(today) ? 'today' : ''}" data-day="${key}" ${key > dayKey(today) ? 'disabled' : ''} aria-label="${d}, ${n} quest${n === 1 ? '' : 's'}${best ? `, best card ${rarityOf(best.rarity).name}` : ''}">${best ? sticker(questSticker(best)) : ''}<span>${d}</span></button>`;
  };
  const root = $('#feed-content');
  root.innerHTML = `
    ${social ? social.entry('feed') : ''}
    <div class="screen-head"><h1>${journalMonth.toLocaleDateString(undefined, y === today.getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' })}</h1>
      <div class="month-nav"><button class="round-btn" data-month="-1" aria-label="Previous month" ${canPrev ? '' : 'disabled'}>${icon('prev')}</button><button class="round-btn" data-month="1" aria-label="Next month" ${canNext ? '' : 'disabled'}>${icon('next')}</button></div></div>
    <div class="calendar">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<span>${d}</span>`).join('')}${'<i></i>'.repeat(blanks)}${Array.from({ length: days }, (_, i) => cell(i + 1)).join('')}
      <div class="day-key">${RARITIES.map((r) => `<span class="hue r-${r.id}"><i></i>${r.name}</span>`).join('')}</div></div>
    ${streakHTML()}
    ${weekGoalHTML(state)}
    <h2>${new Date(`${journalDay}T12:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    <div class="tickets">${cards.map((c) => ticket({ name: questSticker(c), title: c.title, cat: c.cat, xp: c.xp, sub: `${rarityOf(c.rarity).name} card, ${clock(c.ts)}`, attrs: `data-card="${c.id}"` })).join('')}
      ${events.length ? `<div class="group">${events.map((f) => `<div class="line">${sticker(feedSticker(f))}<div class="row-main">${esc(f.text)}</div><time>${clock(f.ts)}</time></div>`).join('')}</div>` : ''}
      ${cards.length || events.length ? '' : `<div class="empty">${sticker('tab-feed')}${journalDay === dayKey(today) ? 'Nothing yet today. Finish a quest to stamp this day.' : 'No quests on this day.'}</div>`}</div>`;
  $$('[data-day]', root).forEach((b) => (b.onclick = () => { journalDay = b.dataset.day; renderFeed(); }));
  $$('[data-month]', root).forEach((b) => (b.onclick = () => { journalMonth = new Date(y, m + +b.dataset.month, 1); renderFeed(); }));
  root.querySelector('[data-saver]').onclick = () => shop.show('saver');
  bindCards(root);
}

// Streak savers cover the days you missed.
function coverMissedDays() {
  const days = useSavers(state);
  if (!days.length) return;
  const names = listNames(days.reverse().map((d) => new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: 'long' })));
  addFeed('saver', `A streak saver covered ${names}`);
  toast(`${sticker('saver')}<span>Streak saved! It covered <b>${names}</b>.</span>`, 3500);
  save(true);
}

// The last seven days, with a flame for each one that had a quest.
function streakHTML() {
  const saved = new Set(state.savedDays);
  const n = streak(state);
  const active = new Set(state.activeDays);
  const week = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return d; });
  const today = active.has(dayKey());
  const next = today ? `Tomorrow’s quest pays ${streakCoins(n + 1)} extra coins.` : n ? `Finish a quest today to make it ${n + 1} and get ${streakCoins(n + 1)} coins.` : 'Finish a quest today to start one.';
  return `<div class="streak"><div class="streak-head">${sticker('flame')}<div><b>${n ? `${n} day streak` : 'No streak yet'}</b>${next}</div></div>
    <div class="streak-days">${week.map((d, i) => {
      const on = active.has(dayKey(d));
      const now = i === 6;
      const covered = !on && saved.has(dayKey(d));
      return `<div class="${on ? 'on' : covered ? 'saved' : ''} ${now ? 'now' : ''}"><i>${covered ? sticker('saver') : on || now ? sticker('flame') : ''}</i>${now ? 'Today' : d.toLocaleDateString(undefined, { weekday: 'short' })}</div>`;
    }).join('')}</div>
    <button class="saver-row" data-saver>${sticker('saver')}<div><b>${state.savers ? `${state.savers} streak saver${state.savers === 1 ? '' : 's'}` : 'No streak savers'}</b>Covers a day you miss</div>${state.savers < MAX_SAVERS ? coinPill(goods('saver').price) : ''}</button></div>`;
}

function playerCardHTML(li) {
  const worn = (slot) => { const g = GEAR.find((x) => x.id === state.equipped[slot]); return g ? sticker(g.sticker, slot) : ''; };
  const days = streak(state);
  return `<div class="player hue" style="--c:var(--accent)"><div class="player-frame">
    <div class="player-art"><span class="tc-tag">Level ${li.level}</span>
      <div class="player-side">${worn('back')}${worn('feet')}</div>
      <div class="player-avatar">${sticker(avatarSticker())}${hatSticker() ? sticker(hatSticker(), 'head') : ''}</div>
      <div class="player-side">${worn('hand')}</div>
    </div>
    <div class="player-name"><h1>${esc(state.player.name)}</h1>
      <div class="xpbar"><div class="xpbar-fill" style="width:${(li.into / li.need) * 100}%"></div></div>
      <div>${li.need - li.into} XP to level ${li.level + 1}</div></div>
    <div class="player-stats"><div><b>${foundCards(state).length}</b>Quests</div><div><b>${fmtDist(state.walk.totalM)}</b>Walked</div><div><b>${days}</b>Day streak</div></div>
  </div></div>`;
}

const dots = (n) => `<span class="dots">${Array.from({ length: SKILL_MAX }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;
const medalPercent = (a) => (state.achievements[a.id] ? 100 : Math.min(99, Math.floor((a.count(state) / a.goal) * 100)));
const medalHTML = (a) => `<span class="medal hue r-${a.hue} ${state.achievements[a.id] ? 'won' : ''}" style="--p:${medalPercent(a)}%"><i>${sticker(a.sticker)}</i></span>`;
// The two medals you're closest to earning, once you've made a start on them.
const nearMedals = () => ACHIEVEMENTS.filter((a) => !state.achievements[a.id] && a.count(state) > 0 && a.count(state) < a.goal)
  .sort((a, b) => b.count(state) / b.goal - a.count(state) / a.goal).slice(0, 2);
const medalToGo = (a) => { const left = a.goal - a.count(state); return `${a.id.startsWith('walk') ? fmtDist(left) : left} to go`; };
const toggle = (label, attr, on) => `<button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${!!on}" aria-label="${label}" ${attr}></button>`;
// A settings row shaped like a luggage tag. With attr, the whole tag is a button.
const tag = (colour, title, sub, right, attr = '') => `<${attr ? 'button' : 'div'} class="tag" style="--c:${colour}" ${attr}><i></i><div class="row-main"><b>${title}</b><div class="row-sub">${sub}</div></div>${right}</${attr ? 'button' : 'div'}>`;

// The recap banner's three cards: your best of the year, with the top one in the middle.
function recapFan() {
  const year = new Date().getFullYear();
  const best = state.cards.filter((c) => new Date(c.ts).getFullYear() === year).sort(bestFirst).slice(0, 3);
  const picks = best.length === 3 ? [best[1], best[2], best[0]].map((c) => [questSticker(c), c.rarity]) : [['mystery', 'epic'], ['nature', 'rare'], ['star', 'legendary']];
  return `<span class="recap-fan" aria-hidden="true">${picks.map(([name, rarity]) => `<i class="hue r-${rarity}">${sticker(name)}</i>`).join('')}</span>`;
}

const since = (ts) => new Date(ts).toLocaleDateString(undefined, new Date(ts).getFullYear() === new Date().getFullYear() ? { month: 'long' } : { month: 'short', year: 'numeric' });

function showMedal(a) {
  const won = state.achievements[a.id];
  const walk = a.id.startsWith('walk');
  const amount = (n) => (walk ? fmtDist(n) : n);
  const so = Math.min(a.goal, a.count(state));
  const status = won > 1e12 ? `Earned ${new Date(won).toLocaleDateString(undefined, { dateStyle: 'medium' })}` : won ? 'Earned' : 'Not earned yet';
  showModal(`<div class="center medal-view hue r-${a.hue}"><div class="medal-top"><span class="ribbon"></span>${medalHTML(a)}</div><h2>${esc(a.name)}</h2><p class="muted">${esc(a.desc)}.</p>
    ${won || a.goal === 1 ? `<p class="medal-status">${status}</p>` : `<div class="medal-bar" style="--p:${medalPercent(a)}%"></div><div class="medal-far"><b>${amount(so)} of ${amount(a.goal)}</b><span>${medalToGo(a)}</span></div>`}
    <div class="modal-actions"><button class="btn dark block" data-close>Done</button></div></div>`);
}

function showSkill(id) {
  const k = SKILLS[id];
  const n = state.skillsSpent[id];
  const can = skillPointsFree(state, levelInfo(state.xp).level) > 0 && n < SKILL_MAX;
  showModal(`<div class="center skill-view">${sticker(k.sticker)}<h2>${k.name}</h2>${dots(n)}<p class="muted">${k.desc}</p>
    <div class="modal-actions">${can ? '<button class="btn primary block" data-spend>Spend 1 point</button>' : `<p class="muted small">${n >= SKILL_MAX ? 'This path is complete.' : 'You get a point each time you level up.'}</p>`}<button class="btn ghost block" data-close>Close</button></div></div>`, (root, close) => {
    root.querySelector('[data-spend]')?.addEventListener('click', () => {
      state.skillsSpent[id]++;
      addFeed(k.sticker, `Trained ${k.name} to ${state.skillsSpent[id]}`);
      save(); close(); renderMe();
    });
  });
}

function renderMe() {
  if (!state.player) return;
  const li = levelInfo(state.xp);
  const free = skillPointsFree(state, li.level);
  const active = [state.luckyCharm ? `${state.luckyCharm} Lucky Charm${state.luckyCharm > 1 ? 's' : ''} active` : '', state.compassActive ? 'Golden Compass active' : ''].filter(Boolean);
  const head = (title, right = '') => `<div class="sec-head"><h2>${title}</h2><span>${right}</span></div>`;
  const near = nearMedals();
  const wearable = GEAR.filter((g) => li.level >= g.level);
  const ahead = GEAR.filter((g) => li.level < g.level);
  const root = $('#me-content');
  const roadAt = root.querySelector('.road')?.scrollLeft || 0;
  root.innerHTML = `
    ${playerCardHTML(li)}
    ${palRow(state)}
    ${eggRow(state)}

    <button class="shop-banner" data-shop><b>Shop</b><span>Hats, companions and more</span>${coinPill(state.coins)}<i aria-hidden="true">${['wizard', 'goldpanda', 'pirate'].map((n) => sticker(n)).join('')}</i></button>

    ${head('Skill paths', `<span class="${free > 0 ? 'hot' : ''}">${free > 0 ? `${free} point${free > 1 ? 's' : ''} to spend` : '1 point per level'}</span>`)}
    <div class="skills">
      ${Object.entries(SKILLS).map(([id, k]) => `<button class="skill hue" style="--c:${k.colour}" data-skill="${id}" aria-label="${k.name}, ${state.skillsSpent[id]} of ${SKILL_MAX}"><span class="skill-pic">${sticker(k.sticker)}</span><div><b>${k.name}</b>${k.short}${dots(state.skillsSpent[id])}</div>${free > 0 && state.skillsSpent[id] < SKILL_MAX ? `<i>${icon('plus')}</i>` : ''}</button>`).join('')}
    </div>

    <button class="recap-banner" data-recap><b>Your ${new Date().getFullYear()} recap</b><span>Your year in quests and cards</span>${recapFan()}</button>

    ${social ? social.entry('me') : ''}

    ${head('Gear', wearable.length ? 'Tap to wear' : '')}
    ${wearable.length ? `<div class="tiles">
      ${wearable.map((g) => {
        const on = state.equipped[g.slot] === g.id;
        return `<button class="tile ${on ? 'on' : ''}" data-gear="${g.id}" aria-pressed="${on}">${on ? `<span class="badge">${icon('check')}</span>` : ''}${sticker(g.sticker)}<b>${esc(g.name)}</b><span>${esc(g.bonus)}</span></button>`;
      }).join('')}
    </div>` : ''}
    ${ahead.length ? `<div class="road-head"><b>Coming up</b><span>${li.need - li.into} XP to level ${li.level + 1}</span></div>
    <div class="road">${ahead.map((g) => `<div><div class="road-pic">${sticker(g.sticker)}<em>Level ${g.level}</em></div><b>${esc(g.name)}</b>${esc(g.bonus)}</div>`).join('')}</div>` : ''}

    ${head('Items', 'Tap to see or use')}
    <div class="shelf">
      ${Object.entries(ITEMS).map(([id, it]) => {
        const n = state.items[id] || 0;
        return `<button class="${n ? '' : 'none'}" data-item="${id}" aria-label="${esc(it.name)}, ${n}">${sticker(it.sticker)}${n ? `<span class="count">${n}</span>` : ''}<b>${esc(it.name)}</b></button>`;
      }).join('')}
    </div>
    <p class="section-note">You find an item every ${fmtDist(DROP_EVERY_M)} you walk.${active.length ? ` ${active.join('. ')}.` : ''}</p>

    ${head('Medals', `${Object.keys(state.achievements).length} of ${ACHIEVEMENTS.length}`)}
    ${near.length ? `<div class="near">${near.map((a) => `<button class="hue r-${a.hue}" data-medal="${a.id}">${sticker(a.sticker)}<div><b>${esc(a.name)}</b>${medalToGo(a)}</div><span class="near-bar" style="--p:${medalPercent(a)}%"></span></button>`).join('')}</div>` : ''}
    <div class="medals">
      ${ACHIEVEMENTS.map((a) => `<button class="medal-item" data-medal="${a.id}">${medalHTML(a)}<b>${esc(a.name)}</b><span>${state.achievements[a.id] ? 'Earned' : `${medalPercent(a)}%`}</span></button>`).join('')}
    </div>

    ${head('Coming next')}
    <p class="section-note coming-note">Tap one to try it early, with made-up players.</p>
    <div class="soon">
      ${[['#c2410c', ['bear', 'fox', 'penguin'], 'Parties', 'Team up for +25% XP', 'parties'], ['#8f5a00', ['star', 'weekly', 'crown'], 'Leaderboards', 'Climb the leagues weekly', 'league'], ['#1f5fd0', ['owl', 'tab-cards', 'frog'], 'Trading', 'Swap cards with players', 'offers'], ['#7d22cf', ['panda', 'magnifier', 'unicorn'], 'Friends’ cards', 'See what they find', 'friends']]
        .map(([colour, art, t, d, page]) => `<button class="hue" style="--c:${colour}" data-try="${page}"><span>${art.map((n) => sticker(n)).join('')}</span><b>${t}</b>${d}</button>`).join('')}
    </div>
    <div class="group line soon-more">${sticker('local')}<div class="row-main"><b>Sponsored local quests</b><div class="row-sub">Real perks from local businesses</div></div></div>

    ${head('Settings')}
    <div class="bag">
      <div class="bag-face">${sticker(avatarSticker())}</div>
      <div class="row-main"><b>${esc(state.player.name)}</b><div>Exploring since ${since(state.player.createdAt)}</div></div>
      <button class="btn small" data-edit>Edit</button>
    </div>
    <div class="tags">
      ${tag('#2f7cf6', 'Quest nearby', 'Tell me while I’m walking', toggle('Quest nearby', 'data-nearby', !state.settings.quietNearby))}
      ${tag('#4a3fb5', 'Night map', 'Goes dark after sunset', toggle('Night map', 'data-night', !state.settings.alwaysDay))}
      ${tag('#1f7fb8', 'Weather on the map', 'Rain, snow and fog', toggle('Weather on the map', 'data-weather', !state.settings.hideWeather))}
      ${tag('#8f8f9a', 'Test mode', 'Tap the map to move', toggle('Test mode', 'data-sim', state.settings.simulate))}
      ${tag('#ffc833', 'Units', state.settings.miles ? 'Miles' : 'Kilometres', icon('next'), 'data-units')}
      ${state.settings.preview ? tag('#2fae5b', 'Multiplayer preview', 'Made-up players', toggle('Multiplayer preview', 'data-preview', true)) : ''}
      ${tag('#e5484d', 'Reset game', 'Deletes everything on this phone', icon('next'), 'data-reset')}
    </div>
    <p class="section-note">IRL Quests, build ${APP_BUILD}. Progress is saved on this phone only. Weather by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>.</p>
  `;
  const road = root.querySelector('.road');
  if (road) road.scrollLeft = roadAt;
  $$('[data-skill]', root).forEach((b) => (b.onclick = () => showSkill(b.dataset.skill)));
  $$('[data-medal]', root).forEach((b) => (b.onclick = () => showMedal(ACHIEVEMENTS.find((a) => a.id === b.dataset.medal))));
  $$('[data-try]', root).forEach((b) => (b.onclick = async () => {
    try { await startSocial(); } catch { toast('Couldn’t open that. Check your connection and try again.'); return; }
    state.settings.preview = true;
    save();
    social.goTo(b.dataset.try);
  }));
  const previewOff = root.querySelector('[data-preview]');
  if (previewOff) previewOff.onclick = () => { state.settings.preview = false; saveState(state, true); location.reload(); };
  root.querySelector('[data-pal]').onclick = () => openPal(state, { hat: hatSticker(), closed: () => renderScreen() });
  root.querySelector('[data-eggs]').onclick = () => showEggs();
  root.querySelector('[data-weather]').onclick = () => { state.settings.hideWeather = !state.settings.hideWeather; save(); showWeather(); renderMe(); };
  root.querySelector('[data-night]').onclick = () => { state.settings.alwaysDay = !state.settings.alwaysDay; save(); showNight(); renderMe(); };
  root.querySelector('[data-nearby]').onclick = () => { state.settings.quietNearby = !state.settings.quietNearby; save(); renderMe(); };
  root.querySelector('[data-units]').onclick = () => {
    state.settings.miles = !state.settings.miles;
    useMiles(state.settings.miles);
    save(); renderMe(); renderHUD(); renderExploreFilters();
    explore.sig = '';
  };
  $$('[data-gear]', root).forEach((b) => (b.onclick = () => {
    const g = GEAR.find((x) => x.id === b.dataset.gear);
    if (state.equipped[g.slot] === g.id) delete state.equipped[g.slot]; else state.equipped[g.slot] = g.id;
    save(); renderMe(); renderHUD();
  }));
  $$('[data-item]', root).forEach((b) => (b.onclick = () => showItem(b.dataset.item)));
  root.querySelector('[data-sim]').onclick = () => setSimulate(!state.settings.simulate);
  root.querySelector('[data-edit]').onclick = () => onboarding(true);
  root.querySelector('[data-shop]').onclick = () => shop.open();
  root.querySelector('[data-recap]').onclick = showRecap;
  root.querySelector('[data-reset]').onclick = () => showModal(`
    <h2>Reset everything?</h2>
    <p class="muted">This deletes your level, cards and coins from this phone. It can't be undone.</p>
    <div class="modal-actions"><button class="btn block danger-fill" data-yes>Delete my progress</button><button class="btn ghost block" data-close>Cancel</button></div>`,
  (r, close) => { r.querySelector('[data-yes]').onclick = async () => { close(); await resetState(); location.reload(); }; });
}

function showItem(id) {
  const it = ITEMS[id];
  const n = state.items[id] || 0;
  showModal(`<div class="center skill-view">${sticker(it.sticker)}<h2>${esc(it.name)}</h2><p class="muted">${esc(it.desc)}</p><p class="muted small">${n ? `You have ${n}.` : 'You don’t have one yet. Keep walking to find items.'}</p>
    <div class="modal-actions">${n ? '<button class="btn primary block" data-use>Use one</button>' : ''}<button class="btn ghost block" data-close>Close</button></div></div>`, (root, close) => {
    root.querySelector('[data-use]')?.addEventListener('click', () => { close(); useItem(id); });
  });
}

function useItem(id) {
  if (!state.items[id]) return;
  const it = ITEMS[id];
  if (id === 'compass' && state.compassActive) { toast('A Golden Compass is already active.'); return; }
  state.items[id]--;
  if (id === 'potion') { gainXP(75); toast(`${sticker('potion')}+75 XP`); }
  if (id === 'star') { gainXP(300); toast(`${sticker('star')}+300 XP`); }
  if (id === 'charm') { state.luckyCharm = (state.luckyCharm || 0) + 1; toast(`${sticker('clover')}Your next card will be Rare or better`); }
  if (id === 'compass') { state.compassActive = true; toast(`${sticker('compass')}Your next quest gives double XP`); }
  addFeed(it.sticker, `Used ${it.name}`);
  checkAchievements();
  save(); renderMe();
}

function showRecap() {
  const year = new Date().getFullYear();
  const cards = foundCards(state).filter((c) => new Date(c.ts).getFullYear() === year);
  const days = state.activeDays.filter((d) => d.startsWith(String(year))).length;
  const byCat = {};
  cards.forEach((c) => (byCat[c.cat] = (byCat[c.cat] || 0) + 1));
  const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  const best = cards.slice().sort(bestFirst)[0];
  showModal(`${confetti()}
    <h1 class="burst-title">${esc(state.player.name)}’s ${year}</h1>
    <div class="burst-main recap">
      ${best ? `${cardHTML(best, { cls: 'big', foot: true, tag: true, el: 'div' })}<p class="burst-text">Your best card of the year</p>` : `<div class="burst-sticker">${sticker('weekly')}</div><p class="burst-text">Finish quests to fill your recap.</p>`}
      <div class="stat-row">
        <div>${sticker('tab-quests')}<div><b>${cards.length}</b>Quests</div></div>
        <div>${sticker('shoe')}<div><b>${fmtDist(state.walk.totalM)}</b>Walked</div></div>
        <div>${sticker('flame')}<div><b>${days}</b>Days</div></div>
      </div>
      <div class="rarities">${RARITIES.map((r) => `<div class="hue r-${r.id}"><b>${cards.filter((c) => c.rarity === r.id).length}</b><span>${r.name}</span></div>`).join('')}</div>
      ${topCat ? `<div class="group line">${sticker(placeSticker({ cat: topCat[0] }))}<div class="row-main">Your favourite kind of quest<b class="wide">${CATS[topCat[0]]?.label}</b></div></div>` : ''}
    </div>
    <div class="burst-actions"><button class="btn dark block" data-close>Close</button></div>
  `, (root) => hydratePhotos(root), { look: 'burst r-legendary' });
}

// =============== Onboarding ===============
function onboarding(edit = false) {
  const names = [...Object.entries(AVATARS), ...GOODS.filter((g) => edit && g.kind === 'companion' && owns(state, g.id)).map((g) => [g.id, g.sticker])];
  const stickerOf = Object.fromEntries(names);
  // On the welcome screen the companions sit in a row you swipe, starting on the fox with others on both sides.
  const row = edit ? names : [...names.slice(-2), ...names.slice(0, -2)];
  let avatar = edit ? state.player?.avatar || names[0][0] : names[1][0];
  const picks = row.map(([a, name]) => `<button data-av="${a}" class="${a === avatar ? 'active' : ''}" aria-label="${name}" aria-pressed="${a === avatar}">${sticker(name)}</button>`).join('');
  const field = `<input type="text" id="ob-name" maxlength="20" placeholder="Your name" aria-label="Explorer name" value="${esc(state.player?.name || '')}" />`;
  const go = `<button class="btn primary block" id="ob-go">${edit ? 'Save' : 'Start exploring'}</button>`;
  const html = edit
    ? `<div class="modal-hero" id="ob-hero">${sticker(stickerOf[avatar] || 'explore')}</div>
      <div class="center"><h2>Edit explorer</h2></div>
      <label class="field" for="ob-name">Explorer name</label>${field}
      <div class="field">Pick your companion</div>
      <div class="avatar-pick">${picks}</div>
      <div class="modal-actions">${go}</div>`
    : `<div class="welcome-art">${['nature', 'local', 'beach', 'mystery', 'star', 'dogs'].map((n) => sticker(n)).join('')}<div id="ob-hero">${sticker(AVATARS[avatar])}</div></div>
      <div class="welcome-text"><h1>Welcome to IRL Quests</h1><p>Finish quests at real places to collect cards, level up and unlock gear.</p>
        ${field}</div>
      <div class="companions" role="group" aria-label="Pick your companion">${picks}</div>
      <div class="welcome-go">${go}<p>We’ll ask for your location. Your progress stays on your phone.</p></div>`;
  return showModal(html, (root, close) => {
    const buttons = $$('[data-av]', root);
    const choose = (b) => {
      if (avatar === b.dataset.av) return;
      avatar = b.dataset.av;
      buttons.forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); });
      $('#ob-hero', root).innerHTML = sticker(stickerOf[avatar]);
    };
    const strip = $('.companions', root);
    if (strip) {
      const centre = (b) => b.offsetLeft + b.offsetWidth / 2 - strip.clientWidth / 2;
      const nearest = () => buttons.reduce((a, b) => (Math.abs(centre(b) - strip.scrollLeft) < Math.abs(centre(a) - strip.scrollLeft) ? b : a));
      strip.scrollLeft = centre($('.active', strip));
      strip.onscroll = () => choose(nearest());
      buttons.forEach((b) => (b.onclick = () => strip.scrollTo({ left: centre(b), behavior: 'smooth' })));
    } else buttons.forEach((b) => (b.onclick = () => choose(b)));
    $('#ob-go', root).onclick = () => {
      const name = $('#ob-name', root).value.trim() || 'Explorer';
      const first = !state.player;
      state.player = { ...(state.player || { createdAt: Date.now() }), name, avatar };
      startPal(state);
      if (first) addFeed('explore', `${name} started their adventure`);
      save(true);
      close();
      renderHUD();
      renderScreen();
      if (first) startGeolocation();
    };
  }, { look: edit ? '' : 'welcome' });
}

function bindUI() {
  $$('#tabbar button').forEach((b) => (b.onclick = () => showScreen(b.dataset.screen)));
  $$('#quest-tabs button').forEach((b) => (b.onclick = () => { questTab = b.dataset.tab; renderQuests(); }));
  $('#hud-shop').onclick = () => shop.open();
  $('#hud-profile').onclick = () => showScreen('me');
  $('#btn-trail').onclick = () => showTrail();
  $('#btn-walk').onclick = () => openWalk();
  setInterval(() => document.visibilityState === 'visible' && checkSky(), 60000); // sunset comes whether you move or not
  setInterval(captureTick, 1000);
  $('#btn-recenter').onclick = () => MapView.recenter(pos);
  bindExplore();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { save(true); return; }
    recheckPosition();
    coverMissedDays();
    renderHUD();
    checkSky();
    if (pos) ensureQuests(state, pos).then((c) => c && (save(), refreshQuests()));
  });
}

// The social screens, with made-up players until there's a server.
// On once someone taps one under "Coming next", or with ?preview=social in the address.
async function startSocial() {
  if (social) return;
  const [{ createSocial }, { sampleSource }] = await Promise.all([import('./social.js'), import('./social-sample.js')]);
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'css/social.css' }));
  social = createSocial(sampleSource(), {
    quests: () => allQuests(state).filter((q) => q.lat != null && !state.completed[q.id]).sort(byDistance),
    avatar: avatarSticker, showScreen, showModal, toast,
  });
  renderScreen();
  social.onScreen(screen);
}

function boot() {
  bindUI();
  const previewOn = state.settings.preview || new URLSearchParams(location.search).get('preview') === 'social';
  if (previewOn) startSocial().catch((e) => console.warn('Social preview failed', e));
  if (!state.player) onboarding();
  else { coverMissedDays(); renderHUD(); startGeolocation(); }
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // When a new version installs, reload once so the whole app switches over together.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update();
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && reg.update());
      })
      .catch((e) => console.warn('SW failed', e));
  }
}

boot();
