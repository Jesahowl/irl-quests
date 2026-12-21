import { loadState, saveState, resetState, putPhoto, getPhotoURL } from './store.js';
import { $, $$, esc, haversine, fmtDist, dayKey, relTime, uid, timeLeftToday, timeLeftWeek } from './util.js';
import { CATS, THEMES, COMPLETE_RADIUS_M, ensureQuests, allQuests, findQuest, themesForDay, themesForWeek, questType, revealNearby } from './quests.js';
import {
  levelInfo, SKILLS, SKILL_MAX, skillPointsFree, GEAR, AVATARS, ITEMS, rollItem, DROP_EVERY_M,
  questXP, walkXPPerKm, RARITIES, rollRarity, rarityOf, ACHIEVEMENTS, streak,
} from './progress.js';
import { openCamera } from './camera.js';
import * as MapView from './map.js';

const APP_BUILD = '2026-12-21.5'; // shown in Me › Settings so we can tell which version is running
const DEFAULT_POS = { lat: -34.9285, lng: 138.6007, acc: 20 }; // Adelaide, for test mode
const state = loadState();
let pos = null; // current position {lat,lng,acc,ts}
let lastWalkPos = null;
let lastRevealPos = null;
let walkXPCarry = 0;
let mapReady = false;
let questTab = 'daily';
let rarityFilter = 'all';
let selectedQuestId = null;

// =============== Helpers ===============
const save = (now) => saveState(state, now);

function toast(msg, ms = 2600) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = msg;
  $('#toasts').appendChild(t);
  setTimeout(() => t.remove(), ms);
}

let modalChain = Promise.resolve();
function showModal(html, bind) {
  modalChain = modalChain.then(() => new Promise((resolve) => {
    const m = $('#modal');
    $('#modal-body').innerHTML = html;
    m.classList.remove('hidden');
    const close = (val) => { m.classList.add('hidden'); $('#modal-body').innerHTML = ''; resolve(val); };
    m.onclick = (e) => { if (e.target === m) close(); };
    $$('[data-close]', m).forEach((b) => (b.onclick = () => close()));
    if (bind) bind($('#modal-body'), close);
  }));
  return modalChain;
}

function addFeed(icon, text, extra = {}) {
  state.feed.unshift({ id: uid(), ts: Date.now(), icon, text, ...extra });
  if (state.feed.length > 300) state.feed.length = 300;
}

function catIcon(cat) { return CATS[cat]?.icon || '📍'; }
// Icon for a quest or card: its place type's icon, else its category's.
function qIcon(x) { return x.tier === 'weekly' ? '⭐' : x.icon || catIcon(x.cat); }
function catColor(cat) { return CATS[cat]?.color || '#888'; }

// =============== XP & progress ===============
function gainXP(amount, reason) {
  const before = levelInfo(state.xp).level;
  state.xp += amount;
  const after = levelInfo(state.xp).level;
  for (let L = before + 1; L <= after; L++) onLevelUp(L);
  renderHUD();
  return amount;
}

function onLevelUp(L) {
  const unlocked = GEAR.filter((g) => g.level === L);
  for (const g of unlocked) if (!state.equipped[g.slot]) state.equipped[g.slot] = g.id;
  addFeed('⬆️', `Reached level ${L}`);
  showModal(`
    <div class="center">
      <div style="font-size:64px">🎉</div>
      <h2 style="margin:6px 0">Level ${L}!</h2>
      <p class="muted">You earned a skill point. Spend it in your profile.</p>
      ${unlocked.map((g) => `<div class="row" style="justify-content:center;margin-top:10px"><span style="font-size:30px">${g.icon}</span><div class="row-main" style="flex:none"><div class="row-title">${esc(g.name)} unlocked</div><div class="row-sub">${esc(g.bonus)}</div></div></div>`).join('')}
      <div class="modal-actions">
        <button class="btn primary block" data-go-me>Spend skill point</button>
        <button class="btn ghost block" data-close>Later</button>
      </div>
    </div>`, (root, close) => {
    root.querySelector('[data-go-me]').onclick = () => { close(); showScreen('me'); };
  });
}

function checkAchievements() {
  for (const a of ACHIEVEMENTS) {
    if (!state.achievements[a.id] && a.test(state)) {
      state.achievements[a.id] = Date.now();
      addFeed(a.icon, `Achievement unlocked: ${a.name}`);
      toast(`${a.icon} Achievement: <b>${esc(a.name)}</b>`, 3500);
      gainXP(25);
    }
  }
}

// =============== Location ===============
function getPos() { return pos; }

function setPosition(p, { simulated = false } = {}) {
  pos = { lat: p.lat, lng: p.lng, acc: p.acc ?? 10, ts: Date.now() };
  state.lastPos = { lat: pos.lat, lng: pos.lng };
  trackWalk(pos, simulated);
  if (!mapReady) startMap();
  MapView.setMe(pos);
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
      if (found && !changed) toast('📍 New quest nearby! Check the map.');
    }
    if (changed || found) { save(); refreshQuests(); }
  });
  if (selectedQuestId) renderSheet();
  if (mapReady) refreshQuests();
  save();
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
  checkAchievements();
  renderHUD();
}

function itemDrop() {
  const found = [rollItem()];
  if (Object.values(state.equipped).includes('pack') && Math.random() < 0.35) found.push(rollItem());
  if (Math.random() < 0.1 * state.skillsSpent.explorer) found.push(rollItem());
  for (const id of found) {
    state.items[id] = (state.items[id] || 0) + 1;
    addFeed(ITEMS[id].icon, `Found ${ITEMS[id].name} while walking`);
    toast(`${ITEMS[id].icon} Found <b>${ITEMS[id].name}</b> while walking!`);
  }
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
        ? 'Location permission was denied. On iPhone: Settings › Privacy › Location Services › Safari Websites › While Using.'
        : 'Could not get your location.');
    },
    { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
  );
}

function askTestMode(reason) {
  showModal(`
    <h2 style="margin-top:0">Location needed</h2>
    <p class="muted">${esc(reason)}</p>
    <p class="muted small">You can try the game in test mode instead: tap anywhere on the map to move your explorer.</p>
    <div class="modal-actions">
      <button class="btn primary block" data-test>Use test mode</button>
      <button class="btn ghost block" data-retry>Try location again</button>
    </div>`, (root, close) => {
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
  renderMe();
}

// =============== Map ===============
function startMap() {
  mapReady = true;
  MapView.initMap($('#map'), pos, {
    onTap: (p) => {
      if (selectedQuestId) { closeSheet(); return; }
      if (state.settings.simulate) setPosition({ ...p, acc: 5 }, { simulated: true });
    },
  });
  refreshQuests();
}

function refreshQuests() {
  if (mapReady) MapView.setQuests(allQuests(state).filter(passesFilters), state.completed, (q) => selectQuest(q.id));
  renderQuests();
  renderExplore();
}

// =============== Explore sheet (pull-up list + filters) ===============
const KM_ANY = 11;
const kmOf = (v) => (v >= KM_ANY ? null : v * 0.5);
const TIERS = [['daily', 'Daily'], ['weekly', 'Weekly'], ['global', 'Anywhere'], ['todo', 'Not done']];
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

function renderExplore() {
  if (!$('#explore')) return;
  const f = filters();
  const all = allQuests(state);
  const shown = all.filter(passesFilters);
  const open = shown.filter((q) => !state.completed[q.id]).length;
  const km = kmOf(f.km);
  $('#ex-sub').textContent = all.length
    ? `${open} quest${open === 1 ? '' : 's'} to do${km != null ? ` within ${km} km` : ''}${f.types.length ? ` · ${f.types.length} type${f.types.length > 1 ? 's' : ''}` : ''}`
    : (pos ? 'Finding quests near you…' : 'Waiting for your location…');
  $('#btn-explore-count').textContent = open || '';
  $('#ex-reset').style.visibility = f.types.length || f.tiers.length || f.km !== KM_ANY ? 'visible' : 'hidden';
  $('#ex-range').value = f.km;
  $('#ex-km').textContent = km == null ? 'Any' : `${km} km`;

  // Type chips: every type in today's/this week's quests, plus any still selected.
  const typeIcons = {};
  all.forEach((q) => { typeIcons[questType(q)] ??= q.lat == null ? catIcon(q.cat === 'deed' ? 'deed' : 'photo') : (q.icon || catIcon(q.cat)); });
  f.types.forEach((t) => (typeIcons[t] ??= '•'));
  const types = Object.keys(typeIcons).sort();
  $('#ex-types').innerHTML = `<button class="chip ${f.types.length ? '' : 'active'}" data-type="">All types</button>` +
    types.map((t) => `<button class="chip ${f.types.includes(t) ? 'active' : ''}" data-type="${esc(t)}">${typeIcons[t]} ${esc(t)}</button>`).join('');
  $('#ex-tiers').innerHTML = TIERS.map(([id, label]) => `<button class="chip ${f.tiers.includes(id) ? 'active' : ''}" data-tier="${id}">${label}</button>`).join('');
  $$('#ex-types [data-type]').forEach((b) => (b.onclick = () => {
    const t = b.dataset.type;
    f.types = !t ? [] : f.types.includes(t) ? f.types.filter((x) => x !== t) : [...f.types, t];
    save(); refreshQuests();
  }));
  $$('#ex-tiers [data-tier]').forEach((b) => (b.onclick = () => {
    const t = b.dataset.tier;
    f.tiers = f.tiers.includes(t) ? f.tiers.filter((x) => x !== t) : [...f.tiers, t];
    save(); refreshQuests();
  }));

  const row = (q) => {
    const done = state.completed[q.id];
    const d = distanceTo(q);
    const where = [q.place, q.lat == null ? 'Anywhere' : d != null ? (inRange(q) ? 'You’re here' : fmtDist(d)) : null].filter(Boolean).join(' · ');
    return `<button class="row ex-row ${done ? 'done' : ''}" data-exq="${esc(q.id)}">
      ${q.lat != null ? `<img class="sheet-sticker" src="${MapView.stickerSrc(q)}" alt="">` : `<div class="sheet-icon" style="background:${catColor(q.cat)}22">${qIcon(q)}</div>`}
      <div class="row-main">
        <div class="row-title">${esc(q.title)}</div>
        <div class="row-sub">${esc(questType(q))}${where ? ' · ' + esc(where) : ''}</div>
        <div class="row-sub desc">${esc(q.desc)}</div>
        <div class="ex-tags">
          <span class="tag xp">+${questXP(state, q)} XP</span>
          <span class="tag">${q.tier === 'weekly' ? '⭐ Weekly · ' + timeLeftWeek() : q.tier === 'global' ? '🌍 Anywhere today' : '⏱ ' + timeLeftToday()}</span>
          ${q.nearby ? '<span class="tag">📍 Nearby find</span>' : ''}
          ${done ? '<span class="tag dist-ok">✓ Done</span>' : ''}
        </div>
      </div>
    </button>`;
  };
  const byDist = (a, b) => (!!state.completed[a.id] - !!state.completed[b.id]) || ((distanceTo(a) ?? 0) - (distanceTo(b) ?? 0));
  const mapQs = shown.filter((q) => q.lat != null).sort(byDist);
  const anyQs = shown.filter((q) => q.lat == null).sort(byDist);
  $('#ex-list').innerHTML = !shown.length
    ? `<div class="empty"><div class="big">🔎</div>${all.length ? 'No quests match these filters.' : 'Quests will appear here.'}</div>`
    : (mapQs.length ? `<div class="ex-section">On the map</div>${mapQs.map(row).join('')}` : '')
      + (anyQs.length ? `<div class="ex-section">Anywhere</div>${anyQs.map(row).join('')}` : '');
  $$('#ex-list [data-exq]').forEach((b) => (b.onclick = () => {
    const q = findQuest(state, b.dataset.exq);
    if (!q) return;
    if (q.lat != null) { MapView.flyTo(q); selectQuest(q.id); } else openAnywhere(q);
  }));
}

function setExploreSnap(snap) {
  const el = $('#explore');
  if (!el) return;
  el.dataset.snap = snap;
  const H = el.clientHeight;
  // closed = fully hidden; the Explore button on the map opens it.
  const y = snap === 'full' ? 0 : snap === 'half' ? Math.round(H * 0.45) : H + 40;
  el.style.setProperty('--ex-y', y + 'px');
  const closed = snap === 'closed';
  $('#btn-recenter').style.opacity = closed ? 1 : 0;
  $('#btn-explore').classList.toggle('hide', !closed);
  if (closed) $('.ex-body', el).scrollTop = 0;
}

function bindExplore() {
  const el = $('#explore');
  if (!el) return; // page HTML from an older version; the next reload fixes it
  const grab = $('.ex-grab', el);
  let startY = 0, startT = 0, lastY = 0, lastT = 0, vel = 0, dragging = false, moved = 0;
  const currentY = () => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
  grab.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    dragging = true; moved = 0;
    startY = lastY = e.clientY; startT = currentY(); lastT = e.timeStamp; vel = 0;
    el.classList.add('dragging');
    grab.setPointerCapture(e.pointerId);
  });
  grab.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dy = e.clientY - startY;
    moved = Math.max(moved, Math.abs(dy));
    const H = el.clientHeight;
    el.style.setProperty('--ex-y', Math.min(H - 60, Math.max(0, startT + dy)) + 'px');
    vel = (e.clientY - lastY) / Math.max(1, e.timeStamp - lastT);
    lastY = e.clientY; lastT = e.timeStamp;
  });
  const end = () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('dragging');
    const snap = el.dataset.snap;
    if (moved < 6) { setExploreSnap(snap === 'half' ? 'full' : 'half'); return; } // tap toggles size
    const H = el.clientHeight;
    const y = currentY();
    const order = ['full', 'half', 'closed'];
    let target;
    if (vel > 0.5) target = order[Math.min(2, order.indexOf(snap) + 1)];
    else if (vel < -0.5) target = order[Math.max(0, order.indexOf(snap) - 1)];
    else target = y < H * 0.22 ? 'full' : y < H * 0.72 ? 'half' : 'closed';
    setExploreSnap(target);
  };
  grab.addEventListener('pointerup', end);
  grab.addEventListener('pointercancel', end);
  $('#btn-explore').onclick = () => setExploreSnap('half');
  $('#ex-close').onclick = () => setExploreSnap('closed');
  $('#ex-range').addEventListener('input', (e) => { filters().km = +e.target.value; refreshQuests(); });
  $('#ex-range').addEventListener('change', () => save());
  $('#ex-reset').onclick = () => { state.settings.filters = { types: [], tiers: [], km: KM_ANY }; save(); refreshQuests(); };
  window.addEventListener('resize', () => setExploreSnap(el.dataset.snap));
  setExploreSnap('closed');
}

function selectQuest(id) {
  selectedQuestId = id;
  $('#explore')?.classList.add('away');
  setExploreSnap('closed');
  $('#btn-explore').classList.add('hide');
  renderSheet();
}

function closeSheet() {
  selectedQuestId = null;
  $('#map-sheet').classList.add('hidden');
  $('#explore')?.classList.remove('away');
  if ($('#explore')?.dataset.snap === 'closed') $('#btn-explore')?.classList.remove('hide');
}

function distanceTo(q) { return pos && q.lat != null ? haversine(pos, q) : null; }
function inRange(q, p = pos) {
  if (q.lat == null) return true;
  if (!p) return false;
  const slack = Math.min(p.acc || 0, 40);
  return haversine(p, q) <= COMPLETE_RADIUS_M + slack;
}

function questMetaTags(q) {
  const d = distanceTo(q);
  const done = state.completed[q.id];
  const tags = [`<span class="tag xp">+${questXP(state, q)} XP</span>`, `<span class="tag">${q.icon || catIcon(q.cat)} ${CATS[q.cat]?.label || ''}</span>`];
  if (q.nearby) tags.push('<span class="tag">📍 Nearby find</span>');
  if (q.tier === 'weekly') tags.push(`<span class="tag">⭐ Weekly · ${timeLeftWeek()} left</span>`);
  else if (q.tier === 'daily') tags.push(`<span class="tag">⏱ ${timeLeftToday()} left</span>`);
  if (d != null && !done) tags.push(`<span class="tag ${inRange(q) ? 'dist-ok' : 'dist-far'}">${inRange(q) ? 'You’re here' : fmtDist(d) + ' away'}</span>`);
  if (done) tags.push(`<span class="tag dist-ok">✓ Completed</span>`);
  return tags.join('');
}

// Text at the top of the pop-up, such as "Weekly nature quest".
function questKind(q) {
  const cat = q.cat === 'animal' ? 'Animal' : CATS[q.cat]?.label || 'Explore';
  const prefix = q.tier === 'weekly' ? 'Weekly ' : q.nearby ? 'Nearby ' : '';
  return `${prefix}${prefix ? cat.toLowerCase() : cat} quest`;
}

const SHEET_ICONS = {
  camera: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  directions: '<path d="M20 4L4 11l7 2 2 7z" fill="currentColor"/>',
};
const sheetIcon = (name) => `<svg class="qp-icon" viewBox="0 0 24 24" aria-hidden="true">${SHEET_ICONS[name]}</svg>`;

// Quest text comes as "What to do. Photo bonus: idea. Anything else."
function questTextHTML(q) {
  const m = q.desc.match(/^(.*?)\s*Photo bonus: ([^.]+)\.\s*(.*)$/s);
  if (!m) return `<p>${esc(q.desc)}</p>`;
  const [, task, photo, rest] = m;
  return `<p>${esc([task, rest].filter(Boolean).join(' '))}</p>
    <p class="qp-photo">${sheetIcon('camera')}<span>Optional photo: ${esc(photo)}. <b>Up to +${PHOTO_BONUS.live * 100}% XP</b></span></p>`;
}

function renderSheet() {
  const q = findQuest(state, selectedQuestId);
  const sheet = $('#map-sheet');
  if (!q) { closeSheet(); return; }
  const done = state.completed[q.id];
  const ok = inRange(q);
  const d = distanceTo(q);
  const where = done ? 'Completed' : d == null ? '—' : ok ? 'You’re here' : fmtDist(d);
  sheet.classList.remove('hidden');
  sheet.style.setProperty('--qc', CATS[q.cat]?.deep || CATS.explore.deep);
  sheet.innerHTML = `
    <div class="qp-frame">
      <div class="qp-top"><span>${questKind(q)}</span><button class="sheet-close" aria-label="Close">✕</button></div>
      <div class="qp-art"><img src="${MapView.stickerSrc(q)}" alt=""><h3>${esc(q.title)}</h3></div>
      <div class="qp-body">
        ${questTextHTML(q)}
        <dl class="qp-stats">
          <div><dt>Distance</dt><dd>${where}</dd></div>
          <div><dt>Ends in</dt><dd>${q.tier === 'weekly' ? timeLeftWeek() : timeLeftToday()}</dd></div>
          <div><dt>Reward</dt><dd>${questXP(state, q)} XP</dd></div>
        </dl>
        <div class="qp-actions">
          ${done ? '<button class="btn qp-main" data-view>View your card</button>'
            : ok ? `<button class="btn qp-main" data-go>${sheetIcon('check')}Check in</button><button class="btn qp-alt" data-go-photo>${sheetIcon('camera')}Add photo</button>`
            : `<button class="btn qp-main" data-dir>${sheetIcon('directions')}Get directions</button>`}
        </div>
      </div>
    </div>
  `;
  sheet.querySelector('.sheet-close').onclick = closeSheet;
  sheet.querySelector('[data-go]')?.addEventListener('click', () => completeQuest(q, false));
  sheet.querySelector('[data-go-photo]')?.addEventListener('click', () => completeQuest(q, true));
  sheet.querySelector('[data-dir]')?.addEventListener('click', () => {
    window.open(`https://maps.apple.com/?daddr=${q.lat},${q.lng}&dirflg=w`, '_blank');
  });
  sheet.querySelector('[data-view]')?.addEventListener('click', () => {
    const c = state.cards.find((c) => c.questId === q.id);
    if (c) showCard(c);
  });
}

// =============== Completing a quest ===============
// Being at the pin is the proof. A photo is optional and earns bonuses.
const PHOTO_BONUS = { live: 0.5, device: 0.25 };

async function completeQuest(q, withPhoto) {
  if (state.completed[q.id]) return;
  if (!inRange(q)) { toast(`Get within ${COMPLETE_RADIUS_M} m of the pin first.`); return; }
  let shot = null;
  if (withPhoto) {
    shot = await openCamera({
      title: q.title,
      hint: q.lat != null ? 'Photograph the place or what you found there.' : q.desc,
      getPos,
    });
    if (!shot) return; // cancelled: nothing happens, they can still check in without a photo
    if (Date.now() - shot.ts > 3 * 60 * 1000) { toast('That photo is too old. Take a fresh one.'); return; }
  }
  // Location check at the moment of completion (or of the photo).
  const at = shot?.pos || pos;
  if (q.lat != null && !inRange(q, at)) { toast('You need to be at the quest location.'); return; }

  let photoKey = null;
  const photo = shot ? (shot.live ? 'live' : 'device') : null;
  if (shot) { photoKey = 'p_' + uid(); await putPhoto(photoKey, shot.blob); }

  const minRare = (state.luckyCharm || 0) > 0;
  if (minRare) state.luckyCharm--;
  const rarity = rollRarity(state, q, { minRare, photo: !!photo });
  let xp = questXP(state, q) + rarityOf(rarity).xp;
  if (photo) xp = Math.round(xp * (1 + PHOTO_BONUS[photo]));
  if (state.compassActive) { xp *= 2; state.compassActive = false; }

  const ts = shot?.ts || Date.now();
  const card = {
    id: uid(), questId: q.id, title: q.title, cat: q.cat, tier: q.tier, rarity,
    place: q.place, lat: at?.lat ?? q.lat ?? null, lng: at?.lng ?? q.lng ?? null,
    ts, photoKey, photo, live: photo === 'live', xp, located: q.lat != null, icon: q.icon || null, pin: q.pin || null,
  };
  state.cards.unshift(card);
  state.completed[q.id] = Date.now();
  const today = dayKey();
  if (!state.activeDays.includes(today)) state.activeDays.push(today);
  addFeed(qIcon(q), `Completed “${q.title}” and pulled a ${rarityOf(rarity).name} card`, { cardId: card.id });
  save(true);

  closeSheet();
  refreshQuests();
  await revealCard(card);
  gainXP(xp);
  checkAchievements();
  save(true);
  renderCards();
  renderFeed();
}

function cardHTML(c, extraClass = '') {
  const r = rarityOf(c.rarity);
  return `
    <button class="qcard r-${c.rarity} ${extraClass}" data-card="${c.id}">
      <div class="qcard-inner">
        ${c.photoKey ? `<div class="qcard-img" data-photo="${c.photoKey}"></div>`
          : `<div class="qcard-img qcard-art" style="--cc:${catColor(c.cat)}"><span>${qIcon(c)}</span></div>`}
        <div class="qcard-info">
          <div class="qcard-title">${esc(c.title)}</div>
          <div class="qcard-sub">${new Date(c.ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}${c.place ? ' · ' + esc(c.place) : ''}</div>
        </div>
        <div class="qcard-rarity">${r.name}</div>
        <div class="qcard-cat">${qIcon(c)}</div>
      </div>
    </button>`;
}

async function hydratePhotos(root) {
  for (const el of $$('[data-photo]', root)) {
    const url = await getPhotoURL(el.dataset.photo);
    if (url) el.style.backgroundImage = `url("${url}")`;
  }
}

function photoTag(c) {
  if (c.photo === 'live' || (c.photo === undefined && c.live)) return '<span class="tag xp">📸 Photo bonus +50%</span>';
  if (c.photo === 'device' || (c.photo === undefined && c.photoKey)) return '<span class="tag xp">📸 Photo bonus +25%</span>';
  return '';
}

function revealCard(card) {
  const r = rarityOf(card.rarity);
  return showModal(`
    <div class="reveal r-${card.rarity}">
      <div class="big-card">${cardHTML(card)}</div>
      <div class="reveal-rarity">${r.name} card</div>
      <h2 style="margin:0">${esc(card.title)}</h2>
      <div class="reward-line">
        <span class="tag xp">+${card.xp} XP</span>
        ${photoTag(card)}
        ${card.located ? '<span class="tag dist-ok">📍 Checked in on location</span>' : ''}
      </div>
      <div class="modal-actions"><button class="btn primary block" data-close>Add to collection</button></div>
    </div>`, (root) => hydratePhotos(root));
}

function showCard(c) {
  const r = rarityOf(c.rarity);
  showModal(`
    <div class="reveal r-${c.rarity}">
      <div class="big-card">${cardHTML(c)}</div>
      <div class="reveal-rarity">${r.name} · ${CATS[c.cat]?.label || ''}${c.tier === 'weekly' ? ' · Weekly' : ''}</div>
      <h2 style="margin:0 0 4px">${esc(c.title)}</h2>
      <div class="muted small">${new Date(c.ts).toLocaleString()}</div>
      ${c.lat != null ? `<div class="muted small">📍 ${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}</div>` : ''}
      <div class="reward-line"><span class="tag xp">+${c.xp} XP</span>${photoTag(c)}</div>
      <div class="modal-actions">
        ${c.lat != null ? '<button class="btn ghost block" data-where>Show on map</button>' : ''}
        <button class="btn primary block" data-close>Done</button>
      </div>
    </div>`, (root, close) => {
    hydratePhotos(root);
    root.querySelector('[data-where]')?.addEventListener('click', () => { close(); showScreen('map'); MapView.flyTo(c); });
  });
}

// =============== Screens ===============
function showScreen(name) {
  $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'screen-' + name));
  $$('#tabbar button').forEach((b) => b.classList.toggle('active', b.dataset.screen === name));
  if (name === 'map') setTimeout(MapView.resize, 30);
  if (name === 'quests') renderQuests();
  if (name === 'cards') renderCards();
  if (name === 'feed') renderFeed();
  if (name === 'me') renderMe();
}

function renderHUD() {
  if (!state.player) return;
  const li = levelInfo(state.xp);
  $('#hud-avatar').textContent = state.player.avatar;
  $('#hud-level').textContent = li.level;
  $('#hud-name').textContent = state.player.name;
  $('#hud-xpfill').style.width = `${(li.into / li.need) * 100}%`;
  $('#hud-xptext').textContent = `${li.into} / ${li.need} XP · Level ${li.level}`;
  $('#hud-streak').textContent = streak(state);
  $('#hud-walk').textContent = fmtDist(state.walk.day === dayKey() ? state.walk.todayM : 0);
}

function renderQuests() {
  $$('#quest-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === questTab));
  const list = $('#quest-list');
  const quests = allQuests(state).filter((q) => q.tier === questTab);
  if (!quests.length) {
    list.innerHTML = `<div class="empty"><div class="big">🧭</div>${pos ? 'Finding quests near you…' : 'Waiting for your location…'}</div>`;
    return;
  }
  const themeList = (ids) => ids.map((t) => `${THEMES[t].icon} ${THEMES[t].label}`).join(' · ');
  const note = {
    daily: `<b>Today:</b> ${themeList(themesForDay())}<br>New places every day · ${timeLeftToday()} left`,
    weekly: `<b>This week:</b> ${themeList(themesForWeek())}<br>Bigger quests, better cards · ${timeLeftWeek()} left`,
    global: 'Do these anywhere today. Good deeds count too.',
  }[questTab];
  const sorted = quests.slice().sort((a, b) => (!!state.completed[a.id] - !!state.completed[b.id]) || ((distanceTo(a) ?? 0) - (distanceTo(b) ?? 0)));
  const doneN = quests.filter((q) => state.completed[q.id]).length;
  list.innerHTML = `<div class="section-note">${note} · ${doneN}/${quests.length} done</div>` + sorted.map((q) => {
    const done = state.completed[q.id];
    const d = distanceTo(q);
    return `<button class="row ${done ? 'done' : ''}" data-q="${esc(q.id)}">
      <div class="sheet-icon" style="background:${catColor(q.cat)}22">${qIcon(q)}</div>
      <div class="row-main"><div class="row-title">${esc(q.title)}</div><div class="row-sub">${done ? 'Completed' : d != null ? (inRange(q) ? 'You’re here!' : fmtDist(d) + ' away') : esc(q.desc)}</div></div>
      <div class="row-right">${done ? '✓' : '+' + questXP(state, q) + ' XP'}</div>
    </button>`;
  }).join('');
  $$('[data-q]', list).forEach((b) => (b.onclick = () => {
    const q = findQuest(state, b.dataset.q);
    if (!q) return;
    if (q.lat != null) { showScreen('map'); MapView.flyTo(q); selectQuest(q.id); }
    else openAnywhere(q);
  }));
}

function openAnywhere(q) {
  const done = state.completed[q.id];
  showModal(`
    <div class="sheet-head">
      <div class="sheet-icon" style="background:${catColor(q.cat)}22">${catIcon(q.cat)}</div>
      <div class="row-main"><h3>${esc(q.title)}</h3><div class="row-sub">${esc(q.desc)}</div></div>
    </div>
    <div class="sheet-meta">${questMetaTags(q)}</div>
    <div class="modal-actions">
      ${done ? '<button class="btn ghost block" data-view>View your card</button>'
        : '<button class="btn primary block" data-go>✓ Mark done</button><button class="btn ghost block" data-go-photo>📸 Done + photo · +50% XP</button>'}
      <button class="btn ghost block" data-close>Close</button>
    </div>`, (root, close) => {
    root.querySelector('[data-go]')?.addEventListener('click', () => { close(); completeQuest(q, false); });
    root.querySelector('[data-go-photo]')?.addEventListener('click', () => { close(); completeQuest(q, true); });
    root.querySelector('[data-view]')?.addEventListener('click', () => {
      close();
      const c = state.cards.find((c) => c.questId === q.id);
      if (c) showCard(c);
    });
  });
}

function renderCards() {
  $('#cards-count').textContent = state.cards.length ? `(${state.cards.length})` : '';
  const filters = [{ id: 'all', name: 'All' }, ...RARITIES];
  $('#rarity-filter').innerHTML = filters.map((f) => {
    const n = f.id === 'all' ? state.cards.length : state.cards.filter((c) => c.rarity === f.id).length;
    return `<button class="chip ${rarityFilter === f.id ? 'active' : ''}" data-r="${f.id}">${f.name} ${n}</button>`;
  }).join('');
  $$('#rarity-filter [data-r]').forEach((b) => (b.onclick = () => { rarityFilter = b.dataset.r; renderCards(); }));
  const cards = state.cards.filter((c) => rarityFilter === 'all' || c.rarity === rarityFilter);
  const grid = $('#card-grid');
  if (!state.cards.length) {
    grid.style.display = 'block';
    grid.innerHTML = '<div class="empty"><div class="big">🃏</div>No cards yet. Complete a quest to pull your first one.</div>';
    return;
  }
  grid.style.display = '';
  grid.innerHTML = cards.map((c) => cardHTML(c)).join('') || '<div class="muted">None of this rarity yet.</div>';
  $$('[data-card]', grid).forEach((b) => (b.onclick = () => showCard(state.cards.find((c) => c.id === b.dataset.card))));
  hydratePhotos(grid);
}

function renderFeed() {
  const list = $('#feed-list');
  if (!state.feed.length) { list.innerHTML = '<div class="empty"><div class="big">📰</div>Your adventures will show up here.</div>'; return; }
  list.innerHTML = state.feed.slice(0, 150).map((f) => {
    const card = f.cardId && state.cards.find((c) => c.id === f.cardId);
    return `<div class="row" ${card ? `data-card="${card.id}"` : ''}>
      ${card ? `<div class="sheet-icon r-${card.rarity}" style="background-size:cover;background-position:center;border:2.5px solid var(--rc)" data-photo="${card.photoKey}"></div>` : `<div class="sheet-icon" style="background:rgba(120,120,128,.1)">${f.icon}</div>`}
      <div class="row-main"><div class="row-title" style="font-weight:600">${esc(f.text)}</div><div class="row-sub">${relTime(f.ts)}</div></div>
    </div>`;
  }).join('');
  $$('[data-card]', list).forEach((b) => (b.onclick = () => showCard(state.cards.find((c) => c.id === b.dataset.card))));
  hydratePhotos(list);
}

function renderMe() {
  if (!state.player) return;
  const li = levelInfo(state.xp);
  const free = skillPointsFree(state, li.level);
  const eq = (slot) => GEAR.find((g) => g.id === state.equipped[slot]);
  const year = new Date().getFullYear();
  $('#me-content').innerHTML = `
    <div class="profile-head">
      <div class="avatar-big">${state.player.avatar}
        ${eq('head') ? `<span class="avatar-gear head">${eq('head').icon}</span>` : ''}
        ${eq('hand') ? `<span class="avatar-gear hand">${eq('hand').icon}</span>` : ''}
        ${eq('back') ? `<span class="avatar-gear back">${eq('back').icon}</span>` : ''}
      </div>
      <div class="row-main">
        <h1 style="margin:0">${esc(state.player.name)}</h1>
        <div class="muted">Level ${li.level} explorer · ${li.into}/${li.need} XP</div>
        <div class="xpbar"><div class="xpbar-fill" style="width:${(li.into / li.need) * 100}%"></div></div>
      </div>
    </div>

    <div class="stat-grid" style="margin-top:14px">
      <div class="stat"><b>${state.cards.length}</b><span>Quests</span></div>
      <div class="stat"><b>${fmtDist(state.walk.totalM)}</b><span>Walked</span></div>
      <div class="stat"><b>${streak(state)}🔥</b><span>Day streak</span></div>
    </div>

    <button class="row" style="margin-top:12px" data-recap>
      <div class="sheet-icon" style="background:linear-gradient(135deg,#ff9f0a,#ff375f);color:#fff">🎁</div>
      <div class="row-main"><div class="row-title">Your ${year} recap</div><div class="row-sub">Your year in quests, cards and kilometres</div></div>
      <div class="row-right">›</div>
    </button>

    <h2>Skill paths ${free > 0 ? `<span class="tag xp" style="vertical-align:middle">${free} point${free > 1 ? 's' : ''} to spend</span>` : ''}</h2>
    ${Object.entries(SKILLS).map(([id, s]) => `
      <div class="skill">
        <div class="skill-top">
          <span style="font-size:26px">${s.icon}</span>
          <div class="row-main"><div class="row-title">${s.name} <span class="muted">${state.skillsSpent[id]}/${SKILL_MAX}</span></div><div class="row-sub">${s.desc}</div></div>
          <button class="btn primary small" data-skill="${id}" ${free > 0 && state.skillsSpent[id] < SKILL_MAX ? '' : 'disabled'}>+1</button>
        </div>
        <div class="pips">${Array.from({ length: SKILL_MAX }, (_, i) => `<div class="pip ${i < state.skillsSpent[id] ? 'on' : ''}"></div>`).join('')}</div>
      </div>`).join('')}
    <p class="section-note">You get 1 skill point per level.</p>

    <h2>Gear</h2>
    <div class="gear-grid">
      ${GEAR.map((g) => {
        const unlocked = li.level >= g.level;
        const on = state.equipped[g.slot] === g.id;
        return `<button class="tile ${unlocked ? '' : 'locked'} ${on ? 'equipped' : ''}" data-gear="${g.id}" ${unlocked ? '' : 'disabled'}>
          <span class="emoji">${g.icon}</span>${esc(g.name)}<span class="req">${unlocked ? (on ? 'Equipped · ' : '') + esc(g.bonus) : 'Level ' + g.level}</span></button>`;
      }).join('')}
    </div>

    <h2>Items</h2>
    <div class="item-grid">
      ${Object.entries(ITEMS).map(([id, it]) => {
        const n = state.items[id] || 0;
        return `<button class="tile ${n ? '' : 'locked'}" data-item="${id}" ${n ? '' : 'disabled'}>
          ${n ? `<span class="count">${n}</span>` : ''}<span class="emoji">${it.icon}</span>${esc(it.name)}<span class="req">${esc(it.desc)}</span></button>`;
      }).join('')}
    </div>
    <p class="section-note">Items drop every ${DROP_EVERY_M} m you walk.${state.luckyCharm ? ` 🍀 ${state.luckyCharm} lucky charm active.` : ''}${state.compassActive ? ' 🧿 Golden Compass active.' : ''}</p>

    <h2>Achievements <span class="muted">${Object.keys(state.achievements).length}/${ACHIEVEMENTS.length}</span></h2>
    <div class="ach-grid">
      ${ACHIEVEMENTS.map((a) => `<div class="tile ${state.achievements[a.id] ? '' : 'locked'}"><span class="emoji">${a.icon}</span>${esc(a.name)}<span class="req">${esc(a.desc)}</span></div>`).join('')}
    </div>

    <h2>Coming next</h2>
    <div class="list">
      ${[['👥', 'Parties', 'Team up with friends or nearby players for +25% XP'], ['🏆', 'Leaderboards', 'Weekly local and friends rankings'], ['🔁', 'Trading', 'Swap cards with other players'], ['🏪', 'Sponsored local quests', 'Real perks from local businesses']]
        .map(([i, t, d]) => `<div class="row"><div class="sheet-icon" style="background:rgba(120,120,128,.1)">${i}</div><div class="row-main"><div class="row-title">${t}</div><div class="row-sub">${d}</div></div><div class="row-right muted">Soon</div></div>`).join('')}
    </div>

    <h2>Settings</h2>
    <div class="list settings">
      <div class="row"><div class="row-main"><div class="row-title">Test mode</div><div class="row-sub">Tap the map to move instead of using GPS</div></div>
        <button class="btn small ${state.settings.simulate ? 'primary' : 'ghost'}" data-sim>${state.settings.simulate ? 'On' : 'Off'}</button></div>
      <div class="row"><div class="row-main"><div class="row-title">Edit explorer</div><div class="row-sub">Change your name or avatar</div></div>
        <button class="btn small ghost" data-edit>Edit</button></div>
      <div class="row"><div class="row-main"><div class="row-title">Reset game</div><div class="row-sub">Deletes all progress and photos on this phone</div></div>
        <button class="btn small ghost" style="color:var(--bad)" data-reset>Reset</button></div>
    </div>
    <p class="section-note" style="margin-top:14px">IRL Quests prototype · build ${APP_BUILD} · progress is saved on this device only.</p>
  `;
  const root = $('#me-content');
  $$('[data-skill]', root).forEach((b) => (b.onclick = () => {
    const id = b.dataset.skill;
    if (skillPointsFree(state, levelInfo(state.xp).level) > 0 && state.skillsSpent[id] < SKILL_MAX) {
      state.skillsSpent[id]++;
      addFeed(SKILLS[id].icon, `Trained ${SKILLS[id].name} to ${state.skillsSpent[id]}`);
      save(); renderMe();
    }
  }));
  $$('[data-gear]', root).forEach((b) => (b.onclick = () => {
    const g = GEAR.find((x) => x.id === b.dataset.gear);
    if (state.equipped[g.slot] === g.id) delete state.equipped[g.slot]; else state.equipped[g.slot] = g.id;
    save(); renderMe(); renderHUD();
  }));
  $$('[data-item]', root).forEach((b) => (b.onclick = () => useItem(b.dataset.item)));
  root.querySelector('[data-sim]').onclick = () => setSimulate(!state.settings.simulate);
  root.querySelector('[data-edit]').onclick = () => onboarding(true);
  root.querySelector('[data-recap]').onclick = showRecap;
  root.querySelector('[data-reset]').onclick = () => showModal(`
    <h2 style="margin-top:0">Reset everything?</h2>
    <p class="muted">This deletes your level, cards and photos from this phone. It can't be undone.</p>
    <div class="modal-actions"><button class="btn block" style="background:var(--bad);color:#fff" data-yes>Delete my progress</button><button class="btn ghost block" data-close>Cancel</button></div>`,
  (r, close) => { r.querySelector('[data-yes]').onclick = async () => { close(); await resetState(); location.reload(); }; });
}

function useItem(id) {
  if (!state.items[id]) return;
  const it = ITEMS[id];
  if (id === 'compass' && state.compassActive) { toast('A Golden Compass is already active.'); return; }
  state.items[id]--;
  if (id === 'potion') { gainXP(75); toast('🧪 +75 XP'); }
  if (id === 'star') { gainXP(300); toast('🌠 +300 XP'); }
  if (id === 'charm') { state.luckyCharm = (state.luckyCharm || 0) + 1; toast('🍀 Your next card will be Rare or better'); }
  if (id === 'compass') { state.compassActive = true; toast('🧿 Next quest gives double XP'); }
  addFeed(it.icon, `Used ${it.name}`);
  checkAchievements();
  save(); renderMe();
}

function showRecap() {
  const year = new Date().getFullYear();
  const cards = state.cards.filter((c) => new Date(c.ts).getFullYear() === year);
  const days = state.activeDays.filter((d) => d.startsWith(String(year))).length;
  const byCat = {};
  cards.forEach((c) => (byCat[c.cat] = (byCat[c.cat] || 0) + 1));
  const topCat = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
  const order = RARITIES.map((r) => r.id);
  const best = cards.slice().sort((a, b) => order.indexOf(b.rarity) - order.indexOf(a.rarity))[0];
  showModal(`
    <div class="center">
      <div class="muted small" style="font-weight:700;letter-spacing:.1em">YOUR ${year} IN QUESTS</div>
      <h2 style="margin:6px 0 14px">${esc(state.player.name)}, what a year.</h2>
    </div>
    <div class="stat-grid">
      <div class="stat"><b>${cards.length}</b><span>Quests</span></div>
      <div class="stat"><b>${fmtDist(state.walk.totalM)}</b><span>Walked</span></div>
      <div class="stat"><b>${days}</b><span>Active days</span></div>
    </div>
    <div class="stat-grid" style="margin-top:10px;grid-template-columns:repeat(5,1fr)">
      ${RARITIES.map((r) => `<div class="stat r-${r.id}" style="padding:8px 4px"><b style="color:var(--rc);font-size:18px">${cards.filter((c) => c.rarity === r.id).length}</b><span>${r.name}</span></div>`).join('')}
    </div>
    ${topCat ? `<p class="center" style="margin-top:14px">Your favourite kind of quest: <b>${catIcon(topCat[0])} ${CATS[topCat[0]]?.label}</b></p>` : ''}
    ${best ? `<p class="center muted small" style="margin-bottom:8px">Best pull of the year</p><div class="big-card" style="width:200px">${cardHTML(best)}</div>` : '<p class="center muted">Complete quests to fill your recap.</p>'}
    <div class="modal-actions"><button class="btn primary block" data-close>Close</button></div>
  `, (root) => hydratePhotos(root));
}

// =============== Onboarding ===============
function onboarding(edit = false) {
  let avatar = state.player?.avatar || AVATARS[0];
  return showModal(`
    <div class="center"><div style="font-size:54px">🗺️</div>
    <h2 style="margin:6px 0 4px">${edit ? 'Edit explorer' : 'Welcome to IRL Quests'}</h2>
    ${edit ? '' : '<p class="muted">Real places. Real photos. Complete quests around you to pull collectible cards, level up and unlock gear.</p>'}</div>
    <label class="small muted" style="font-weight:600">Explorer name</label>
    <input type="text" id="ob-name" maxlength="20" placeholder="e.g. Jesse" value="${esc(state.player?.name || '')}" />
    <div class="small muted" style="font-weight:600;margin-top:14px">Pick your companion</div>
    <div class="avatar-pick">${AVATARS.map((a) => `<button data-av="${a}" class="${a === avatar ? 'active' : ''}">${a}</button>`).join('')}</div>
    ${edit ? '' : '<p class="small muted">We’ll ask for your location and camera. Photos and progress stay on your phone.</p>'}
    <div class="modal-actions"><button class="btn primary block" id="ob-go">${edit ? 'Save' : 'Start exploring'}</button></div>
  `, (root, close) => {
    $$('[data-av]', root).forEach((b) => (b.onclick = () => {
      avatar = b.dataset.av;
      $$('[data-av]', root).forEach((x) => x.classList.toggle('active', x === b));
    }));
    $('#ob-go', root).onclick = () => {
      const name = $('#ob-name', root).value.trim() || 'Explorer';
      const first = !state.player;
      state.player = { ...(state.player || { createdAt: Date.now() }), name, avatar };
      if (first) addFeed('🧭', `${name} started their adventure`);
      save(true);
      close();
      renderHUD();
      renderMe();
      if (first) startGeolocation();
    };
  });
}

// =============== Boot ===============
function bindUI() {
  $$('#tabbar button').forEach((b) => (b.onclick = () => showScreen(b.dataset.screen)));
  $$('#quest-tabs button').forEach((b) => (b.onclick = () => { questTab = b.dataset.tab; renderQuests(); }));
  $('#hud-profile').onclick = () => showScreen('me');
  $('#btn-recenter').onclick = () => MapView.recenter(pos);
  bindExplore();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') { renderHUD(); if (pos) ensureQuests(state, pos).then((c) => c && (save(), refreshQuests())); }
  });
}

function boot() {
  bindUI();
  if (!window.maplibregl) {
    $('#gps-status').textContent = 'Map failed to load. Check your connection.';
  }
  if (!state.player) onboarding();
  else { renderHUD(); startGeolocation(); }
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
