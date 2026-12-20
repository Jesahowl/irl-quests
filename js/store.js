// Game state (localStorage) and photo storage (IndexedDB).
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
    achievements: {}, // id -> ts
    feed: [],
    walk: { totalM: 0, todayM: 0, day: '', sinceDropM: 0 },
    activeDays: [], // 'YYYY-MM-DD' with at least one completion
    anchors: {}, // 'day:YYYY-MM-DD' / 'week:YYYY-Www' -> { lat, lng, quests: [...] }
    luckyCharm: 0, // pending rarity boosts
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

export async function putPhoto(key, blob) {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction('photos', 'readwrite');
    tx.objectStore('photos').put(blob, key);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
}

const urlCache = new Map();
export async function getPhotoURL(key) {
  if (!key) return null;
  if (urlCache.has(key)) return urlCache.get(key);
  const d = await db();
  const blob = await new Promise((res, rej) => {
    const req = d.transaction('photos').objectStore('photos').get(key);
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  urlCache.set(key, url);
  return url;
}
