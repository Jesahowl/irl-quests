// Game state (localStorage), and photos on cards from when the game had them (IndexedDB).
const KEY = 'irlq.state.v1';

export function defaultState() {
  return {
    version: 1,
    player: null, // { name, avatar, createdAt }
    xp: 0,
    skillsSpent: { explorer: 0, photographer: 0, socialite: 0 },
    equipped: {}, // slot -> gearId
    items: {}, // itemId -> count
    cards: [], // see cards.js
    completed: {}, // questId -> ts
    capture: {}, // quests you've spent time at but not finished (see capture.js)
    achievements: {}, // id -> ts
    feed: [],
    walk: { totalM: 0, todayM: 0, day: '', sinceDropM: 0 }, // plus days: metres for each day, and goalWeek (see week-goal.js)
    eggs: null, // the nest (see eggs.js)
    route: null, // the walk you're on (see route.js)
    activeDays: [], // 'YYYY-MM-DD' with at least one completion
    anchors: {}, // 'day:YYYY-MM-DD' / 'week:YYYY-Www' -> { lat, lng, quests: [...] }
    spent: [], // cards used up by combining
    sets: {}, // finished card sets -> when you took the prize (see sets.js)
    pal: null, // how far you've walked with each companion (see companion.js)
    dayChest: '', // the day the daily chest was last opened
    coins: null, // worked out from past quests the first time
    owned: [], // things from the shop and prizes from rivals, by id
    wear: {}, // 'hat' | 'back' | 'trail' -> id
    savers: 0, // streak savers held
    trail: null, // the treasure trail you're on, or the last one (see trail.js)
    weather: null, // the last reading (see sky.js)
    savedDays: [], // days a saver covered
    luckyCharm: 0, // pending rarity boosts
    duel: { team: null, day: '', prizes: 0, played: 0, wins: 0, beaten: {} }, // beaten: wins against each rival. team: card ids, or null for your strongest
    lastPos: null,
    settings: { simulate: false },
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    return Object.assign(defaultState(), JSON.parse(raw));
  } catch (e) {
    console.warn('State load failed', e);
    return defaultState();
  }
}

let saveTimer = null;
export function saveState(state, immediate = false) {
  const write = () => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.warn('Save failed', e); }
  };
  clearTimeout(saveTimer);
  if (immediate) write(); else saveTimer = setTimeout(write, 250);
}

export function resetState() {
  localStorage.removeItem(KEY);
  return new Promise((res) => {
    const req = indexedDB.deleteDatabase('irlq');
    req.onsuccess = req.onerror = req.onblocked = () => res();
  });
}

// ---------- IndexedDB photos ----------
let dbPromise = null;
function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open('irlq', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('photos');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

const write = async (key, blob) => {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', 'readwrite');
    tx.objectStore('photos').put(blob, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
};
const read = async (key) => {
  const d = await db();
  return new Promise((res, rej) => {
    const req = d.transaction('photos').objectStore('photos').get(key);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
};

// Small copy for the card lists, made the first time it's needed. Full photos are only for single big cards.
const THUMB_W = 480;
async function thumbOf(key) {
  const saved = await read(key + '_small');
  if (saved) return saved;
  const full = await read(key);
  if (!full) return null;
  try {
    const bmp = await createImageBitmap(full);
    const scale = Math.min(1, THUMB_W / bmp.width);
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * scale), height: Math.round(bmp.height * scale) });
    canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    const small = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.8));
    if (!small) return full;
    await write(key + '_small', small);
    return small;
  } catch { return full; }
}

const urlCache = new Map();
export async function getPhotoURL(key, small = false) {
  const id = small ? key + '_small' : key;
  if (!urlCache.has(id)) {
    const blob = small ? await thumbOf(key) : await read(key);
    if (!blob) return null;
    urlCache.set(id, URL.createObjectURL(blob));
  }
  return urlCache.get(id);
}
